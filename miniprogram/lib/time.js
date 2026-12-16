// Persisted order timestamps come from the server. Display explicitly in UTC+8, independent of device timezone.
function beijingTime(value){
  if(!value)return '—';
  const milliseconds=new Date(value).getTime();if(!Number.isFinite(milliseconds))return '—';
  return new Date(milliseconds+8*3600000).toISOString().slice(0,19).replace('T',' ');
}
module.exports={beijingTime};
