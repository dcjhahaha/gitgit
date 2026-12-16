// Preview only. These flags are not payment authorization.
// Production balances and coin purchases must be verified by the server.
const currencyName='俱乐部币';
const coinsPerYuan=1;
function coinText(priceCents){
  const amount=Number(priceCents);
  if(!Number.isSafeInteger(amount)||amount<0)return '—';
  return (amount*coinsPerYuan/100).toFixed(2).replace(/\.00$/,'');
}
module.exports={currencyName,coinsPerYuan,coinText,rechargeEnabled:false,purchaseEnabled:false,rateConfirmed:true,refundPolicyConfirmed:true};

