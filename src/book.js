import {Operations} from './operations.js';
import {isRedeemed} from './assets.js';
import {DatabaseSync} from 'node:sqlite';

function positive(value) {
 if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Expected positive safe integer');
 return value;
}
function text(value) {
 if (typeof value !== 'string' || !value.trim() || value.length > 200) throw new Error('Invalid identifier or name');
 return value;
}

export class Book {
 constructor(path) {
  this.db = new DatabaseSync(path);
  this.db.exec(`PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, name TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS instruments(symbol TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, reference TEXT NOT NULL UNIQUE, account TEXT NOT NULL REFERENCES accounts(id), symbol TEXT REFERENCES instruments(symbol), kind TEXT NOT NULL, quantity INTEGER NOT NULL, cash INTEGER NOT NULL, at TEXT NOT NULL);
   CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'Events are immutable'); END;
   CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'Events are immutable'); END;`);
 }
 account(id,name) {this.db.prepare('INSERT INTO accounts VALUES(?,?)').run(text(id),text(name));}
 instrument(symbol,name,price) {this.db.prepare('INSERT INTO instruments VALUES(?,?,?)').run(text(symbol),text(name),positive(price));}
 assertTradable(symbol){if(!this.db.prepare('SELECT symbol FROM instruments WHERE symbol=?').get(symbol))throw new Error('Unknown instrument');if(isRedeemed(this.db,symbol))throw new Error('Instrument has been redeemed; new trades and orders are closed');}
 accounts() {return this.db.prepare('SELECT * FROM accounts ORDER BY id').all();}
 instruments() {return this.db.prepare('SELECT * FROM instruments ORDER BY symbol').all();}
 events() {return this.db.prepare('SELECT * FROM events ORDER BY id').all();}
 portfolio(account,asOf=Number.MAX_SAFE_INTEGER) {
  if (!this.db.prepare('SELECT id FROM accounts WHERE id=?').get(account)) throw new Error('Unknown account');
  if (!Number.isSafeInteger(asOf) || asOf < 0) throw new Error('Invalid event boundary');
  const rows = this.db.prepare('SELECT * FROM events WHERE account=? AND id<=? ORDER BY id').all(account,asOf);
  let cash=0; const quantities=new Map();
  for (const e of rows) {
   cash+=e.cash;
   if (!Number.isSafeInteger(cash)) throw new Error('Cash exceeds safe integer range');
   if(e.symbol) quantities.set(e.symbol,(quantities.get(e.symbol)||0)+e.quantity);
  }
  const holdings=[...quantities].filter(([,quantity])=>quantity!==0).map(([symbol,quantity])=>{
   const instrument=this.db.prepare('SELECT * FROM instruments WHERE symbol=?').get(symbol);
   const value=quantity*instrument.price;
   if (!Number.isSafeInteger(value)) throw new Error('Value exceeds safe integer range');
   return {...instrument,quantity,value};
  });
  const total=cash+holdings.reduce((a,h)=>a+h.value,0);
  if (!Number.isSafeInteger(total)) throw new Error('Total exceeds safe integer range');
  return {account,cash,holdings,total,valuation:'Stored reference prices; as-of reconstructs quantities and cash only'};
 }
 atomic(callback) {
  const nested=this.db.isTransaction;
  this.db.exec(nested?'SAVEPOINT book_operation':'BEGIN IMMEDIATE');
  try {const value=callback(); this.db.exec(nested?'RELEASE book_operation':'COMMIT');return value;}
  catch(error){this.db.exec(nested?'ROLLBACK TO book_operation':'ROLLBACK');
   if(nested)this.db.exec('RELEASE book_operation');
   throw error;}
 }
 append(account,symbol,kind,quantity,cash,reference) {
  const result=this.db.prepare('INSERT INTO events(reference,account,symbol,kind,quantity,cash,at) VALUES(?,?,?,?,?,?,?)').run(text(reference),account,symbol,kind,quantity,cash,new Date().toISOString());
  return Number(result.lastInsertRowid);
 }
 deposit(account,cents,reference) {
  positive(cents);
  return this.atomic(()=>{
   const p=this.portfolio(account);
   if (!Number.isSafeInteger(p.cash+cents) || !Number.isSafeInteger(p.total+cents)) throw new Error('Amount exceeds safe integer range');
   if(BigInt(new Operations(this).balances(account).cash)+BigInt(cents)>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Settled cash exceeds safe integer range');
   return this.append(account,null,'DEPOSIT',0,cents,reference);
  });
 }
 trade(account,symbol,side,quantity,price,reference) {
  positive(quantity);positive(price);const notional=quantity*price;
  if (!Number.isSafeInteger(notional)) throw new Error('Notional exceeds safe integer range');
  if (!['BUY','SELL'].includes(side)) throw new Error('Invalid side');
  return this.atomic(()=>{
   this.assertTradable(symbol);const p=this.portfolio(account);
   if(!this.db.prepare('SELECT symbol FROM instruments WHERE symbol=?').get(symbol)) throw new Error('Unknown instrument');
   const units=p.holdings.find(h=>h.symbol===symbol)?.quantity||0;
   let reservedCash=0,reservedUnits=0;
   if(this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='orders'").get()){
    for(const order of this.db.prepare("SELECT * FROM orders WHERE account=? AND status IN ('OPEN','PARTIAL')").all(account)){
     const remaining=order.quantity-order.filled;
     if(order.side==='BUY')reservedCash+=remaining*order.limit_price;
     else if(order.symbol===symbol)reservedUnits+=remaining;
    }
   }
   if(side==='BUY' && p.cash-reservedCash<notional) throw new Error('Insufficient cash');
   if(side==='SELL' && units-reservedUnits<quantity) throw new Error('Insufficient position');
   const cash=side==='BUY'?-notional:notional;
   if(!Number.isSafeInteger(p.cash+cash) || !Number.isSafeInteger(units+(side==='BUY'?quantity:-quantity))) throw new Error('Balance exceeds safe integer range');
   const id=this.append(account,symbol,side,side==='BUY'?quantity:-quantity,cash,reference);
   this.portfolio(account);
   return id;
  });
 }
 close(){this.db.close();}
}
