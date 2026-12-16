function snapshot(order,receivedAt=Date.now()){
  const deadline=Date.parse(order?.confirmationDeadline);
  if(order?.status!=='review'||order.confirmationPolicyVersion!==1||!Number.isFinite(deadline)||!Number.isFinite(order.serverNow))return null;
  return {deadline,serverNow:order.serverNow,receivedAt};
}
function remaining(clock,now=Date.now()){
  if(!clock)return 0;
  return Math.max(0,clock.deadline-clock.serverNow-Math.max(0,now-clock.receivedAt));
}
function text(milliseconds){
  const seconds=Math.ceil(Math.max(0,milliseconds)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60);
  return `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}
function deadlineText(value){
  const ms=Date.parse(value);if(!Number.isFinite(ms))return '';
  return new Date(ms+8*3600000).toISOString().slice(0,16).replace('T',' ')+'（北京时间）';
}
module.exports={snapshot,remaining,text,deadlineText};
