const crypto=require('crypto');

const chatStatuses=['assigned','serving','completion_review','review','cancel_requested','cancelled','completed','aftercare','aftercare_closed'];
const closedStatuses=['cancelled','completed','aftercare_closed'];
const pageSize=20;

function access(order,openid,role){
  if(!order?.assignedOpenid||!chatStatuses.includes(order.status))throw Error('订单接单后才能聊天');
  if(order.ownerOpenid===openid)return 'customer';
  if(role?.role==='admin'&&role.active===true)return 'admin';
  if(role?.role==='worker'&&role.active===true&&order.assignedOpenid===openid)return 'worker';
  throw Error('无权查看此订单的聊天记录');
}

function present(message,openid){
  return {id:message._id,sequence:message.sequence,author:message.author,text:message.text,createdAt:message.createdAt,mine:message.senderOpenid===openid};
}

module.exports=function orderChat(db,document){
  const orders=db.collection('club_orders');
  return async function handle(event,openid,role){
    const id=event.id;
    if(typeof id!=='string'||!/^DL_[a-zA-Z0-9_-]{10,120}$/.test(id))throw Error('订单编号无效');
    if(event.action==='orderChatRead'){
      const before=event.before;
      if(before!=null&&(!Number.isSafeInteger(before)||before<1))throw Error('聊天记录位置无效');
      const order=await document(orders,id);
      const viewer=access(order,openid,role);
      const fields={orderId:id};
      if(viewer==='worker')fields.workerOpenid=openid;
      if(before!=null)fields.sequence=db.command.lt(before);
      const {data}=await db.collection('club_order_messages').where(fields).orderBy('sequence','desc').limit(pageSize+1).get();
      if(viewer==='worker'){
        const current=await document(orders,id);
        access(current,openid,role);
      }
      return {
        orderNo:order.orderNo||'',serviceName:order.serviceName,
        counterpart:viewer==='worker'?order.nickname:viewer==='customer'?order.playerName:'',
        canSend:viewer!=='admin'&&!closedStatuses.includes(order.status),
        viewer,assignmentVersion:order.chatAssignmentVersion??0,
        items:data.slice(0,pageSize).reverse().map(message=>present(message,openid)),hasMore:data.length>pageSize
      };
    }

    const text=typeof event.text==='string'?event.text.trim():'';
    if(!text||text.length>500)throw Error('聊天消息需为 1 至 500 字');
    if(typeof event.requestId!=='string'||!/^[-\w]{10,64}$/.test(event.requestId))throw Error('请求编号无效');
    const messageId=crypto.createHash('sha256').update(JSON.stringify([id,openid,event.requestId])).digest('hex');
    return db.runTransaction(async tx=>{
      const orderCollection=tx.collection('club_orders');
      const order=await document(orderCollection,id);
      const staff=order?.ownerOpenid===openid?null:await document(tx.collection('club_staff_roles'),openid);
      const author=access(order,openid,staff);
      if(author==='admin')throw Error('无权在订单聊天中发送消息');
      if(!Number.isSafeInteger(event.assignmentVersion)||event.assignmentVersion!==(order.chatAssignmentVersion??0))throw Error('订单已转单，请刷新会话后再发送');
      const messages=tx.collection('club_order_messages');
      const existing=await document(messages,messageId);
      if(existing){
        if(existing.workerOpenid!==order.assignedOpenid)throw Error('订单已转单，请刷新会话后再发送');
        return present(existing,openid);
      }
      if(closedStatuses.includes(order.status))throw Error('订单已结束，聊天记录仅可查看');
      const sequence=(order.chatSequence??0)+1;
      if(!Number.isSafeInteger(sequence)||sequence<1)throw Error('聊天记录编号异常');
      const message={orderId:id,workerOpenid:order.assignedOpenid,senderOpenid:openid,author,text,sequence,createdAt:new Date().toISOString()};
      await messages.doc(messageId).set({data:message});
      await orderCollection.doc(id).update({data:{chatSequence:sequence}});
      return present({...message,_id:messageId},openid);
    });
  };
};

module.exports.chatStatuses=chatStatuses;
