import {investmentOverview} from './overview.js';
import {DemoSessions} from './demo-sessions.js';
import {Assets} from './assets.js';
import {Allocations} from './allocations.js';
import {Alerts} from './alerts.js';
import {historicalRisk} from './historical-risk.js';
import {Valuations} from './performance.js';
import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {Book} from './book.js';
import {Orders} from './orders.js';
import {importCSV,exportBook} from './data.js';
import {scenario} from './risk.js';
import {Operations} from './operations.js';
import {Master} from './master.js';
import {Compliance} from './compliance.js';
import {Corporate} from './corporate.js';
import {Cash} from './cash.js';
import {Rebalance} from './rebalance.js';
import {Models} from './models.js';

const root=fileURLToPath(new URL('../public/',import.meta.url));
const assets={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css'],'/operations-ui.js':['operations-ui.js','text/javascript'],'/setup-ui.js':['setup-ui.js','text/javascript'],'/compliance-ui.js':['compliance-ui.js','text/javascript'],'/corporate-ui.js':['corporate-ui.js','text/javascript'],'/cash-ui.js':['cash-ui.js','text/javascript'],'/rebalance-ui.js':['rebalance-ui.js','text/javascript'],'/models-ui.js':['models-ui.js','text/javascript'],'/performance-ui.js':['performance-ui.js','text/javascript'],'/alerts-ui.js':['alerts-ui.js','text/javascript'],'/allocations-ui.js':['allocations-ui.js','text/javascript'],'/assets-ui.js':['assets-ui.js','text/javascript'],'/demo-ui.js':['demo-ui.js','text/javascript'],'/overview-ui.js':['overview-ui.js','text/javascript']};
export function createApp(path,{seedDemo=true,demoSessions=null,sandbox=false}={}){
 const demos=demoSessions??new DemoSessions(),ownsDemos=demoSessions===null;
 const book=new Book(path);const orders=new Orders(book);const operations=new Operations(book);const master=new Master(book);const compliance=new Compliance(book);const corporate=new Corporate(book);const cash=new Cash(book);const rebalance=new Rebalance(book);const models=new Models(book);const valuations=new Valuations(book);const alerts=new Alerts(book);const allocations=new Allocations(book);const assetsModel=new Assets(book);
 if(seedDemo&&!book.accounts().length)book.atomic(()=>{
  book.account('global','Global Opportunities');book.account('income','Income Strategy');
  book.instrument('ACME','Acme Industries',12500);book.instrument('NORTH','Northstar Systems',8400);book.instrument('BOND','Bond Index Demo ETF',10200);
  for(const [symbol,type,sector] of [['ACME','EQUITY','Industrials'],['NORTH','EQUITY','Technology'],['BOND','ETF','Bond funds']])assetsModel.define(symbol,{type,currency:'USD',sector},'Synthetic demo classification');
  book.deposit('global',10000000,'seed-global');book.deposit('income',5000000,'seed-income');
  book.trade('global','ACME','BUY',200,12500,'seed-acme');book.trade('global','NORTH','BUY',300,8400,'seed-north');
  book.trade('income','BOND','BUY',300,10200,'seed-bond');
 });
 const server=http.createServer(async(req,res)=>{
  const origin=`http://127.0.0.1:${req.socket.localPort}`;
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(req.headers.host!==origin.slice(7)){send(403,{error:'Invalid host'});return;}
  try{
   const url=new URL(req.url,origin);
   if(req.method==='GET' && assets[url.pathname]){
    const [file,type]=assets[url.pathname];res.writeHead(200,{'Content-Type':type});res.end(readFileSync(resolve(root,file)));return;
   }
   if(req.method==='GET' && url.pathname==='/api/state'){
    send(200,{overview:investmentOverview(book),workspace:{kind:sandbox?'SANDBOX':'BOOK',ephemeral:path===':memory:'},demoSessions:demos.list(),demoSessionLimit:demos.limit,assetDefinitions:assetsModel.list(),assetDetails:book.instruments().map(i=>{const definition=assetsModel.get(i.symbol);let couponPerUnit=null;try{if(definition.type==='BOND')couponPerUnit=assetsModel.couponRate(i.symbol);}catch{}return {...i,...definition,couponPerUnit,redeemed:assetsModel.isRedeemed(i.symbol)};}),exposures:book.accounts().map(a=>assetsModel.exposures(a.id)),executionBlocks:allocations.list(),alertChecks:alerts.checks(),alertCases:alerts.list(),alertEvents:alerts.history(),historicalRisk:book.accounts().map(a=>historicalRisk(book,a.id)),performance:book.accounts().map(a=>valuations.performance(a.id)),modelVersions:models.versions(),modelAssignments:models.assignments(),mode:'Local workspace with sample and imported data',accounts:book.accounts(),instruments:book.instruments(),portfolios:book.accounts().map(a=>({...book.portfolio(a.id),available:orders.available(a.id)})),orders:orders.list(),audit:orders.audit(),events:book.events(),settlements:book.accounts().flatMap(a=>operations.list(a.id)),settledBalances:book.accounts().map(a=>({account:a.id,...operations.balances(a.id)})),reconciliations:operations.reconciliations(),masterAudit:master.history(),ruleProfiles:book.accounts().map(a=>({account:a.id,rules:compliance.profile(a.id)})),ruleAudit:compliance.history(),portfolioAlerts:book.accounts().map(a=>({account:a.id,violations:compliance.monitor(a.id)})),corporateActions:corporate.list(),cashMovements:cash.list(),cashAvailability:book.accounts().map(a=>cash.available(a.id)),settlementRevision:operations.history().at(-1)?.id||0});return;
   }
   if(req.method==='GET' && url.pathname==='/api/export'){res.setHeader('Content-Disposition','attachment; filename="appolon-book.json"');send(200,exportBook(book));return;}
   if(req.method!=='POST'){send(404,{error:'Not found'});return;}
   if(req.headers.origin && req.headers.origin!==origin){send(403,{error:'Invalid origin'});return;}
   if(req.headers['content-type']!=='application/json'){send(415,{error:'Expected application/json'});return;}
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>1048576){send(413,{error:'Request too large'});return;}}
   const data=JSON.parse(body);
   if(!data || Array.isArray(data) || typeof data!=='object')throw new Error('Expected JSON object');
   if(url.pathname==='/api/demo-sessions'){send(201,await demos.create(()=>createApp(':memory:',{seedDemo:true,demoSessions:demos,sandbox:true})));return;}
   if(url.pathname==='/api/asset-definitions'){send(201,assetsModel.define(data.symbol,data.definition,data.reason));return;}
   if(url.pathname==='/api/allocations'){if(typeof data.preview!=='boolean')throw new Error('Explicit execution allocation preview flag required');send(200,allocations.run(data.allocation,data.preview));return;}
   if(url.pathname==='/api/alert-checks'){send(201,alerts.scan(data.account,data.reason));return;}
   if(url.pathname==='/api/alert-responses'){send(200,alerts.transition(data));return;}
   if(url.pathname==='/api/valuation-batches'){send(201,valuations.captureAll(data));return;}
   if(url.pathname==='/api/valuations'){send(201,valuations.capture(data));return;}
   if(url.pathname==='/api/models'){send(201,models.define(data));return;}
   if(url.pathname==='/api/model-assignments'){send(201,models.assign(data));return;}
   if(url.pathname==='/api/rebalance'){if(typeof data.preview!=='boolean')throw new Error('Explicit rebalance preview flag required');send(200,data.preview?rebalance.preview(data.allocation):rebalance.createDrafts(data.allocation));return;}
   if(url.pathname==='/api/cash'){if(typeof data.preview!=='boolean'||(!data.preview&&!data.movement?.expected))throw new Error('Preview and review state are required before committing');send(200,cash.run(data.movement,data.preview));return;}
   if(url.pathname==='/api/corporate'){if(typeof data.preview!=='boolean'||(!data.preview&&!data.action?.expected))throw new Error('Preview and review state are required before committing');send(200,corporate.run(data.action,data.preview));return;}
   if(url.pathname==='/api/compliance'){send(200,compliance.configure(data.account,data.rules,data.reason));return;}
   if(url.pathname==='/api/accounts'){send(201,master.account(data.id,data.name,data.reason));return;}
   if(url.pathname==='/api/instruments'){send(201,master.instrument(data.symbol,data.name,data.price,data.reason,data.definition));return;}
   if(url.pathname==='/api/prices'){send(200,master.price(data.symbol,data.price,data.reason));return;}
   if(url.pathname==='/api/deposits'){send(201,{event:book.deposit(data.account,data.amount,data.reference)});return;}
   if(url.pathname==='/api/settlements'){send(200,operations.transition(data.reference,data.status,data.note));return;}
   if(url.pathname==='/api/reconcile'){send(201,operations.reconcile(data.account,data.reference,data.view,data.cash,data.positions));return;}
   if(url.pathname==='/api/import'){if(typeof data.preview!=='boolean')throw new Error('Explicit preview flag required');send(200,importCSV(book,data.csv,data.preview));return;}
   if(url.pathname==='/api/scenario'){send(200,scenario(book,data.account,data.shocks));return;}
   if(url.pathname==='/api/orders'){if(Object.hasOwn(data,'creationNote'))throw new Error('Order creation metadata is internal');const {id,account,symbol,side,quantity,limit}=data;send(201,orders.create({id,account,symbol,side,quantity,limit}));return;}
   const match=url.pathname.match(/^\/api\/orders\/([^/]+)\/(submit|cancel|fill)$/);
   if(match){const id=decodeURIComponent(match[1]);const action=match[2];
    const result=action==='fill'?orders.fill(id,data.quantity,data.price,data.reference):orders[action](id);send(200,result);return;
   }
   if(url.pathname==='/api/limits'){orders.setLimit(data.account,data.max);send(200,{ok:true});return;}
   send(404,{error:'Not found'});
  }catch(error){send(400,{error:error.message});}
 });
 if(ownsDemos)server.once('close',()=>{demos.close().catch(error=>console.error('Demo shutdown failed:',error.message));});
 return {server,book,orders,operations,demos};
}
export function launch({path='data/demo.sqlite',port=3100,seedDemo=true,sandbox=path===':memory:'}={}){
 const resolvedPath=path===':memory:'?':memory:':resolve(path);if(resolvedPath!==':memory:')mkdirSync(dirname(resolvedPath),{recursive:true});const app=createApp(resolvedPath,{seedDemo,sandbox}),{server,book,demos}=app;let stopping=false;
 server.once('error',error=>{console.error('Appolon server could not start:',error.message);demos.close().finally(()=>{book.close();process.exitCode=1;});});
 server.listen(port,'127.0.0.1',()=>console.log(`Appolon: http://127.0.0.1:${server.address().port} (${sandbox?'ephemeral demo':'local workspace'}; seed data is synthetic)`));
 const stop=()=>{if(stopping)return;stopping=true;server.close(async()=>{try{await demos.close();book.close();process.exit(0);}catch(error){console.error('Appolon shutdown failed:',error.message);process.exit(1);}});};for(const signal of ['SIGTERM','SIGINT'])process.on(signal,stop);return app;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))launch({path:process.env.APPOLON_DB||'data/demo.sqlite',port:Number(process.env.PORT||3100),seedDemo:process.env.APPOLON_SEED_DEMO!=='0'});
