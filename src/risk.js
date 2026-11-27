function safe(value){const number=Number(value);if(!Number.isSafeInteger(number))throw new Error('Scenario amount exceeds safe integer range');return number;}
function shocked(value,bps){const numerator=BigInt(value)*BigInt(bps);const sign=numerator<0n?-1n:1n;const absolute=numerator*sign;return safe(sign*((absolute+5000n)/10000n));}

export function scenario(book,account,shocks){
 if(!shocks||typeof shocks!=='object'||Array.isArray(shocks))throw new Error('Expected symbol-to-basis-point shock object');
 const instruments=new Set(book.instruments().map(i=>i.symbol));
 for(const [symbol,bps] of Object.entries(shocks)){
  if(!instruments.has(symbol))throw new Error('Unknown scenario instrument');
  if(!Number.isSafeInteger(bps)||bps < -10000||bps > 100000)throw new Error('Shock must be integer basis points between -10000 and 100000');
 }
 const p=book.portfolio(account);
 const holdings=p.holdings.map(h=>{const shockBps=Object.hasOwn(shocks,h.symbol)?shocks[h.symbol]:0;const pnl=shocked(h.value,shockBps);return {...h,shockBps,pnl,projectedValue:safe(BigInt(h.value)+BigInt(pnl)),weight:p.total?h.value/p.total:0};});
 const pnl=safe(holdings.reduce((a,h)=>a+BigInt(h.pnl),0n));
 return {account,cash:p.cash,currentTotal:p.total,pnl,projectedTotal:safe(BigInt(p.total)+BigInt(pnl)),holdings,assumptions:'Deterministic price shocks on held instruments only; cash unchanged, open orders excluded, no probabilistic forecast. P&L rounded per instrument to cents, halves away from zero.'};
}
