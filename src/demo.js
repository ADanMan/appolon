import {Book} from './book.js';
const book=new Book(':memory:');
book.account('global','Global Opportunities');
book.instrument('ACME','Acme Industries',12500);
book.deposit('global',10000000,'opening-cash');
book.trade('global','ACME','BUY',200,12500,'demo-fill');
console.log(JSON.stringify({mode:'Synthetic demonstration data',portfolio:book.portfolio('global'),events:book.events()},null,2));
book.close();
