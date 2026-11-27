import {Valuations} from './performance.js';
function check(value,message){if(!value)throw new Error(message);}
const day=86400000;
export function returnDistribution(returns){
 check(Array.isArray(returns)&&returns.length<=100000&&returns.every(r=>typeof r==='number'&&Number.isFinite(r)&&r>=-1),'Expected finite observed returns no lower than -100 percent');
 let mean=0,m2=0;for(const [index,r] of returns.entries()){const delta=r-mean;mean+=delta/(index+1);m2+=delta*(r-mean);}check(Number.isFinite(m2),'Return dispersion exceeds supported numerical range');
 const n=returns.length,losses=returns.map(r=>-r).sort((a,b)=>a-b);let var95=null,es95=null;
 if(n>=100){
  var95=Math.max(0,losses[Math.ceil(95*n/100)-1]);
  const descending=losses.slice().reverse(),full=Math.floor(n/20),remainder=n%20;let tail=0;for(let i=0;i<full;i++)tail+=descending[i]*20;if(remainder)tail+=descending[full]*remainder;es95=Math.max(0,tail/n);
 }
 return {meanReturn:n>=20?mean:null,volatility:n>=20?Math.sqrt(Math.max(0,m2)/(n-1)):null,worstReturn:n>=20?-losses.at(-1):null,var95,es95};
}
export function historicalRisk(book,account){
 const archive=new Valuations(book),daily=archive.performance(account,{daily:true});let selected=[],boundaryReason=null;
 for(const interval of daily.intervals.slice().reverse()){
  if(selected.length===252)break;
  if(interval.return===null){boundaryReason='An unavailable return ends the contiguous risk window';break;}
  if(Math.floor(Date.parse(interval.toAt)/day)-Math.floor(Date.parse(interval.fromAt)/day)!==1||interval.durationMs<22*3600000||interval.durationMs>26*3600000){boundaryReason='A missing date or incomparable daily cadence ends the risk window';break;}
  selected.push(interval);
 }
 selected.reverse();const n=selected.length,reasons=[];if(boundaryReason)reasons.push(boundaryReason);if(n<20)reasons.push(`At least 20 comparable daily returns are required for mean, sample volatility and worst return; ${n} available`);if(n<100)reasons.push(`At least 100 comparable daily returns are required for empirical 95% loss quantile and tail mean; ${n} available`);
 return {account,dailyObservations:daily.observations.length,samples:n,fromAt:selected[0]?.fromAt??null,toAt:selected.at(-1)?.toAt??null,...returnDistribution(selected.map(i=>i.return)),reasons,minimumVolatilitySamples:20,minimumTailSamples:100,maximumSamples:252,method:'Historical realized account-return distribution, not current-portfolio historical simulation or a forecast. Last archived observation per UTC calendar day; latest contiguous daily intervals of 22–26 hours, maximum 252. Missing dates or unavailable returns end the window. Sample standard deviation uses n−1. Empirical 95% loss quantile uses nearest rank; tail mean integrates exactly the worst 5% of empirical mass. Loss metrics have a zero floor. No annualization, trading-calendar assumption or regulatory capital claim. Manual marks and Modified Dietz estimates limit reliability.'};
}
