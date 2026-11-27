import {Assets} from './assets.js';
import {Allocations} from './allocations.js';
import {Alerts} from './alerts.js';
import {Valuations} from './performance.js';
import {Models} from './models.js';
import {Cash} from './cash.js';
import {Corporate} from './corporate.js';
import {Compliance} from './compliance.js';
import {Master} from './master.js';
import {Operations} from './operations.js';
const columns=['reference','account','kind','symbol','quantity','price_cents','amount_cents'];

function parseCSV(csv){
 if(typeof csv!=='string'||Buffer.byteLength(csv)>262144)throw new Error('CSV must be text of at most 256 KiB');
 const rows=[];let row=[],field='',quoted=false,closed=false;
 const finishField=()=>{row.push(field);field='';closed=false;};
 const finishRow=()=>{finishField();if(row.some(v=>v!==''))rows.push(row);row=[];};
 for(let i=0;i<csv.length;i++){
  const c=csv[i];
  if(quoted){if(c==='"'){if(csv[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c===','){finishField();continue;}
  if(c==='\n'||c==='\r'){if(c==='\r'&&csv[i+1]==='\n')i++;finishRow();continue;}
  if(closed)throw new Error('Unexpected text after quoted CSV field');
  if(c==='"'){if(field)throw new Error('Quote inside unquoted CSV field');quoted=true;}else field+=c;
 }
 if(quoted)throw new Error('Unterminated quoted CSV field');
 if(field||row.length||closed)finishRow();
 if(!rows.length||rows[0].length!==columns.length||columns.some((column,i)=>rows[0][i]!==column))throw new Error(`Expected CSV header: ${columns.join(',')}`);
 return rows.slice(1).map((r,i)=>{if(r.length!==columns.length)throw new Error(`CSV row ${i+2}: expected seven fields`);return Object.fromEntries(columns.map((c,n)=>[c,r[n]]));});
}
function amount(value){if(!/^\d+$/.test(value))throw new Error('Expected positive integer cents or whole units');const number=Number(value);if(!Number.isSafeInteger(number)||number<=0)throw new Error('Value outside positive safe integer range');return number;}

export function importCSV(book,csv,preview=true){
 if(typeof preview!=='boolean')throw new Error('Preview must be boolean');
 const rows=parseCSV(csv);if(!rows.length)throw new Error('CSV has no operations');
 const rollback=new Error('Preview rollback');let result;
 try{book.atomic(()=>{
  for(const [i,row] of rows.entries()){
   try{
    if(row.kind==='DEPOSIT'){
     if(row.symbol||row.quantity||row.price_cents)throw new Error('Deposit must not contain instrument, quantity or price');
     book.deposit(row.account,amount(row.amount_cents),row.reference);
    }else if(['BUY','SELL'].includes(row.kind)){
     if(row.amount_cents)throw new Error('Trade must not contain amount_cents');
     book.trade(row.account,row.symbol,row.kind,amount(row.quantity),amount(row.price_cents),row.reference);
    }else throw new Error('Supported kinds: DEPOSIT, BUY, SELL');
   }catch(error){throw new Error(`CSV row ${i+2}: ${error.message}`);}
  }
  result={preview,rows:rows.length,portfolios:book.accounts().map(a=>book.portfolio(a.id)),note:'Imported operations are recorded now in file order, not backdated.'};
  if(preview)throw rollback;
 });}catch(error){if(error!==rollback)throw error;}
 return result;
}

export function exportBook(book){
 const operations=new Operations(book);const master=new Master(book);const compliance=new Compliance(book);const corporate=new Corporate(book);const cash=new Cash(book);
 return book.atomic(()=>({version:10,exportedAt:new Date().toISOString(),currency:'USD',accounts:book.accounts(),instruments:book.instruments(),events:book.events(),orders:book.db.prepare('SELECT * FROM orders ORDER BY id').all(),limits:book.db.prepare('SELECT * FROM limits ORDER BY account').all(),audit:book.db.prepare('SELECT * FROM order_audit ORDER BY id').all(),settlements:operations.history(),reconciliations:operations.reconciliations(),masterAudit:master.history(),complianceProfiles:compliance.profiles(),complianceAudit:compliance.history(),corporateActions:corporate.list(),cashMovements:cash.list(),modelVersions:new Models(book).versions(),modelAssignments:new Models(book).assignments(),valuations:new Valuations(book).list(),alertChecks:new Alerts(book).checks(),alertCases:new Alerts(book).cases(),alertEvents:new Alerts(book).history(),executionBlocks:new Allocations(book).list(),assetDefinitions:new Assets(book).list()}));
}
