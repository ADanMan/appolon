import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
import {importCSV,exportBook} from '../src/data.js';
const header='reference,account,kind,symbol,quantity,price_cents,amount_cents\n';
function setup(){const b=new Book(':memory:');b.account('a','Account A');b.instrument('ABC','ABC',100);new Orders(b);return b;}
test('CSV preview uses transaction validation, persists nothing, commit applies all operations',()=>{
 const b=setup();const csv=header+'"deposit,one",a,DEPOSIT,,,,10000\r\nfill-one,a,BUY,ABC,20,100,\n';
 const preview=importCSV(b,csv,true);assert.equal(preview.rows,2);assert.equal(preview.portfolios[0].cash,8000);assert.equal(b.events().length,0);
 importCSV(b,csv,false);assert.equal(b.portfolio('a').holdings[0].quantity,20);assert.equal(b.events()[0].reference,'deposit,one');
 assert.throws(()=>importCSV(b,csv,false),/UNIQUE/);assert.equal(b.events().length,2);b.close();
});
test('invalid later rows roll back earlier valid rows; malformed or ambiguous values rejected',()=>{
 const b=setup();
 assert.throws(()=>importCSV(b,header+'good,a,DEPOSIT,,,,10000\nbad,a,SELL,ABC,1,100,\n',false),/position/);assert.equal(b.events().length,0);
 for(const csv of [header+'x,a,DEPOSIT,,,,1e4',header+'x,a,BUY,ABC,1.2,100,',header+'"unterminated,a,DEPOSIT,,,,100',header+'x,a,DEPOSIT,ABC,,,100',header+'x,a,DEPOSIT,,,,100,extra','wrong\nx'])assert.throws(()=>importCSV(b,csv,false));
 assert.equal(b.events().length,0);b.close();
});
test('portable export includes rules, orders, audit and immutable ledger without mutating state',()=>{
 const b=setup();b.deposit('a',10000,'d');const o=new Orders(b);o.setLimit('a',5000);o.create({id:'o',account:'a',symbol:'ABC',side:'BUY',quantity:10,limit:100});o.submit('o');
 const data=exportBook(b);assert.equal(data.version,10);assert.equal(data.events.length,1);assert.equal(data.orders[0].status,'OPEN');assert.equal(data.limits[0].max_notional,5000);assert.equal(data.audit.length,2);assert.equal(data.accounts[0].id,'a');b.close();
});
