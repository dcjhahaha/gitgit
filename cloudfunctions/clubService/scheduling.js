// The staff document is also the transaction lock for a worker's reservations.
module.exports = db => {
  const activeStates=['assigned','serving','completion_review','review','cancel_requested'];
  function interval(order){
    const match=String(order.slot||'').match(/^(\d{2}:\d{2})[–-](\d{2}:\d{2})$/);
    if(!match)return null;
    const start=new Date(order.date+'T'+match[1]+':00+08:00').getTime();
    let end;
    if(order.pricing==='hour')end=start+Number(order.hours)*3600000;
    else end=new Date(order.date+'T'+(match[2]==='24:00'?'00:00':match[2])+':00+08:00').getTime()+(match[2]==='24:00'?86400000:0);
    return Number.isFinite(start)&&Number.isFinite(end)&&end>start?{orderId:order._id,start,end}:null;
  }
  async function legacy(openid){
    // Include pre-upgrade assignments; page to avoid silently missing a conflict.
    const items=[];let page=0;
    while(true){
      const result=await db.collection('club_orders').where({assignedOpenid:openid,status:db.command.in(activeStates)}).orderBy('_id','asc').skip(page*100).limit(100).get();
      items.push(...result.data);if(result.data.length<100)break;page++;
    }
    return items;
  }
  async function reserve(tx,openid,order,oldOrders){
    const ref=tx.collection('club_staff_roles').doc(openid);
    let worker;
    try{worker=(await ref.get()).data;}catch(e){if(/not exist|not found|-502005/i.test(String(e.message)))throw Error('陪玩不可接单');throw e;}
    if(worker?.role!=='worker'||worker.active!==true)throw Error('陪玩不可接单');
    if(worker.acceptingOrders===false)throw Error('陪玩已暂停接新单，请联系管理员');
    if(openid===order.ownerOpenid)throw Error('陪玩不能接自己的订单');
    const next=interval(order);
    if(!next)throw Error('预约时间数据异常，请联系管理员');
    if(next.end<=Date.now())throw Error('该预约时段已结束，无法接单');
    const stored=(worker.reservations||[]).filter(r=>r.end>Date.now()&&r.orderId!==order._id);
    const older=oldOrders.filter(o=>o._id!==order._id).map(interval).filter(Boolean);
    if([...stored,...older].some(r=>r.start<next.end&&next.start<r.end))throw Error('你在该时段已有未结束订单，请先完成或协调转单');
    await ref.update({data:{reservations:[...stored,next]}});
    return worker;
  }
  async function release(tx,openid,id){
    if(!openid)return;
    const ref=tx.collection('club_staff_roles').doc(openid);
    let worker;
    try{worker=(await ref.get()).data;}catch(e){if(/not exist|not found|-502005/i.test(String(e.message)))return;throw e;}
    if(worker?.reservations)await ref.update({data:{reservations:worker.reservations.filter(r=>r.orderId!==id)}});
  }
  return {legacy,reserve,release,interval};
};

