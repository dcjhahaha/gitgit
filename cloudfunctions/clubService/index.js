const cloud=require('wx-server-sdk');
const catalog=require('./catalog');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
const db=cloud.database();
const orders=db.collection('club_orders');
const firstOrderSequence=202611211934;
const staff=db.collection('club_staff_roles');
const onboarding=require('./onboarding')(db);
const scheduling=require('./scheduling')(db);
const staffManagement=require('./staff-management')(db);
const completion=require('./completion')(cloud,db);
const settlement=require('./settlement')(db);
const autoCompletion=require('./auto-completion')(db,scheduling,settlement);
const rankings=require('./rankings')(db);
const feedback=require('./feedback')(db);
const products=require('./products')(cloud,db);
const payoutProfiles=require('./payout-profiles')(cloud,db);
const workerProfile=require('./worker-profile')(cloud,db);
const bookingWorkers=require('./booking-workers')(db);
const makeOrderChat=require('./order-chat');
const orderChat=makeOrderChat(db,document);

function fail(message){throw new Error(message);}
function requiredText(value,max,label){const v=String(value||'').trim();if(!v||v.length>max)fail(`${label}需为 1 至 ${max} 字`);return v;}
function shanghaiDate(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function validDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')||value<shanghaiDate())fail('预约日期无效');
  const d=new Date(value+'T00:00:00+08:00');
  if(!Number.isFinite(d.getTime())||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)!==value)fail('预约日期无效');
  return value;
}
async function document(collection,id){try{return (await collection.doc(id).get()).data||null;}catch(e){if(/not exist|not found|does not exist|-502005/i.test(String(e?.message||e)))return null;throw e;}}
async function roleFor(openid){return await document(staff,openid);}
// 大厅与待抢订单对打手只暴露必要信息；只有自己正在服务的订单才返回联系方式。
function workerView(order){const {_openid,ownerOpenid,contact,gameId,...safe}=order;return safe;}
function view(order,role,openid){
  if(role?.role!=='worker')return order;
  const own=!!openid&&order.assignedOpenid===openid;
  const {paymentReceiptId,...safe}=own&&['serving','review','aftercare'].includes(order.status)?order:workerView(order);
  if(own&&order.gameId)safe.gameId=order.gameId;
  return {...safe,workerEstimate:settlement.estimate(order)};
}
function authorize(order,openid,role){
  if(order.ownerOpenid===openid)return 'customer';
  if(role?.role==='admin')return 'admin';
  if(role?.role==='worker'){
    if(order.assignedOpenid===openid)return 'worker';
    // 抢单大厅里的待抢订单，打手可只读查看详情。
    if(['pending','confirmed'].includes(order.status)&&!order.assignedOpenid)return 'worker';
  }
  fail('无权访问此订单');
}
function createInput(input,service){
  if(!input||typeof input!=='object')fail('预约信息不完整');
  const hours=Number(input.hours);
  if(service.pricing==='hour'&&(!Number.isInteger(hours)||hours<1||hours>4))fail('预约时长需为 1 至 4 小时');
  if(!catalog.platforms.includes(input.platform)||!catalog.slots.includes(input.slot))fail('请选择有效平台和时段');
  const date=validDate(input.date);
  if(new Date(`${date}T${input.slot.slice(0,5)}:00+08:00`).getTime()<=Date.now())fail('该时段已开始');
  const nickname=requiredText(input.nickname,24,'游戏昵称');
  if(typeof input.gameId!=='string')fail('请填写游戏 ID');
  const gameId=requiredText(input.gameId,64,'游戏 ID');
  if(/[\s\u0000-\u001f\u007f\u200b-\u200f\ufeff]/.test(gameId))fail('游戏 ID 不能包含空格或不可见字符');
  const contact=input.contact==null||input.contact===''?'':requiredText(input.contact,20,'联系方式');
  if(contact&&!/^(1\d{10}|[a-zA-Z][a-zA-Z0-9_-]{5,19})$/.test(contact))fail('请填写手机号或有效微信号');
  const note=String(input.note||'').trim();if(note.length>200)fail('备注不能超过 200 字');
  if(input.consent!==true)fail('请先同意预约说明');
  const requestId=String(input.requestId||'');if(!/^[a-zA-Z0-9_-]{10,40}$/.test(requestId))fail('请求编号无效');
  return {serviceVersion:service.version,serviceDescription:service.description,serviceId:service.id,serviceName:service.name,category:service.category,pricing:service.pricing,unitPrice:service.price,hours:service.pricing==='hour'?hours:1,total:service.price*(service.pricing==='hour'?hours:1),platform:input.platform,date,slot:input.slot,nickname,gameId,contact,note};
}
async function create(openid,input){
  if(!input||!/^[a-zA-Z0-9_-]{10,40}$/.test(String(input.requestId||'')))fail('请求编号无效');
  const id=`DL_${openid}_${input.requestId}`;
  let target='';
  if(input.preferredWorkerId!=null&&input.preferredWorkerId!==''){
    // A lost response must remain retryable even if the worker has since gone offline.
    const existing=await document(orders,id);
    if(existing){if(existing.ownerOpenid!==openid)fail('订单编号冲突');return existing;}
    target=await bookingWorkers.resolve(openid,input.preferredWorkerId);
  }
  const priorBookings=target?await scheduling.legacy(target):[];
  return db.runTransaction(async tx=>{
    const ref=tx.collection('club_orders').doc(id),existing=await document(tx.collection('club_orders'),id);
    if(existing){if(existing.ownerOpenid!==openid)fail('订单编号冲突');return existing;}
    const service=await products.purchase(tx,input.serviceId,input.productVersion);
    const clean=createInput(input,service),stamp=new Date().toISOString();
    // Allocate the display number and write the order in the same transaction.
    // A retry returns the existing order above and never consumes a new number.
    const counters=tx.collection('club_counters');
    const counter=await document(counters,'order_sequence');
    const previous=counter?counter.value:0;
    if(!Number.isSafeInteger(previous)||previous<0||previous>=Number.MAX_SAFE_INTEGER)fail('订单编号计数异常，请联系管理员');
    const sequence=Math.max(firstOrderSequence,previous+1);
    const orderNo=String(sequence);
    const order={_id:id,ownerOpenid:openid,...clean,serviceTags:service.tags||[],orderNo,paymentMode:'test_reservation',paymentStatus:'unpaid',status:'pending',assignedOpenid:'',playerName:'待抢单',createdAt:stamp,updatedAt:stamp};
    let submission='测试预约已提交并进入抢单大厅';
    if(target){
      const worker=await scheduling.reserve(tx,target,order,priorBookings);
      if(!bookingWorkers.supports(worker,clean.pricing))fail('陪玩不接这一类订单，请重新选择');
      const playerName=worker.name||'俱乐部打手';
      Object.assign(order,{status:'assigned',assignmentMode:'designated',assignedOpenid:target,playerName,originalDesignatedName:playerName});
      submission='测试预约已指定 '+playerName+'，等待打手开工';
    }
    order.history=[{at:stamp,text:submission+'；未付款、未扣俱乐部币'}];
    await counters.doc('order_sequence').set({data:{value:sequence,updatedAt:stamp}});
    const {_id,...data}=order;await ref.set({data});return order;
  });
}
// 抢单大厅：所有待抢订单，按预约时间从近到远。
async function pool(role,event){
  if(role?.role!=='worker'||role.active!==true)fail('需要陪玩权限');
  const page=Number(event.page||0);
  if(!Number.isSafeInteger(page)||page<0)fail('订单页码无效');
  const category=event.category||'all',categories={wen:'文官 · 包时娱乐',wu:'武官 · 保底护航'};
  if(category!=='all'&&!Object.prototype.hasOwnProperty.call(categories,category))fail('接单专区无效');
  const fields={status:db.command.in(['pending','confirmed']),assignedOpenid:''};
  if(category!=='all')fields.category=categories[category];
  const result=await orders.where(fields).orderBy('date','asc').orderBy('slot','asc').orderBy('_id','asc').skip(page*20).limit(21).get();
  return {items:result.data.slice(0,20).map(o=>view(o,role)),hasMore:result.data.length>20,page};
}
async function list(openid,role,scope){
  let query;
  if(scope==='admin'){if(role?.role!=='admin')fail('需要客服权限');query=orders;}
  else if(scope==='worker'){if(role?.role!=='worker')fail('需要陪玩权限');query=orders.where({assignedOpenid:openid});}
  else if(scope==='customer'||!scope)query=orders.where({ownerOpenid:openid});
  else fail('未知订单范围');
  const result=await query.limit(100).get();
  return result.data.map(o=>view(o,scope==='worker'?role:null,openid)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
async function listPage(role,event){
  if(role?.role!=='admin')fail('需要管理权限');
  const page=Number(event.page||0);
  if(!Number.isSafeInteger(page)||page<0)fail('订单页码无效');
  const groups={all:null,pool:['pending','confirmed'],assigned:['assigned'],serving:['serving'],completion_review:['completion_review'],review:['review'],cancel_requested:['cancel_requested'],history:['completed','cancelled'],aftercare:['aftercare','aftercare_closed']};
  const filter=event.filter||'all';
  if(!Object.prototype.hasOwnProperty.call(groups,filter))fail('订单分类无效');
  const fields=groups[filter]?{status:db.command.in(groups[filter])}:{};
  const keyword=String(event.keyword||'').trim();
  if(keyword.length>160)fail('订单搜索内容过长');
  if(keyword){
    if(event.searchBy==='id'){
      if(/^\d{1,16}$/.test(keyword))fields.orderNo=keyword.replace(/^0+(?=\d)/,'').padStart(6,'0');
      else fields._id=keyword;
    }
    else if(event.searchBy==='contact')fields.contact=keyword;
    else if(event.searchBy==='nickname')fields.nickname=db.RegExp({regexp:keyword.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),options:'i'});
    else fail('订单搜索方式无效');
  }
  const query=Object.keys(fields).length?orders.where(fields):orders;
  const result=await query.orderBy('createdAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
  return {items:result.data.slice(0,20),hasMore:result.data.length>20,page};
}
const customerGroups={all:null,chat:makeOrderChat.chatStatuses,waiting:['pending','confirmed','assigned'],serving:['serving'],settlement:['completion_review','review'],active:['pending','confirmed','assigned','serving','completion_review','cancel_requested'],completion_review:['completion_review'],review:['review'],completed:['completed','cancelled'],aftercare:['aftercare','aftercare_closed']};
async function customerPage(openid,event){
  const page=Number(event.page||0),filter=event.filter||'all';
  if(!Number.isSafeInteger(page)||page<0)fail('订单页码无效');
  if(!Object.prototype.hasOwnProperty.call(customerGroups,filter))fail('订单分类无效');
  const fields={ownerOpenid:openid};
  if(customerGroups[filter])fields.status=db.command.in(customerGroups[filter]);
  const result=await orders.where(fields).orderBy('createdAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
  return {items:result.data.slice(0,20),hasMore:result.data.length>20,page};
}
async function customerSummary(openid){
  const result={};
  await Promise.all(['all','active','review','aftercare'].map(async key=>{
    const fields={ownerOpenid:openid};if(customerGroups[key])fields.status=db.command.in(customerGroups[key]);
    result[key]=(await orders.where(fields).count()).total;
  }));
  return result;
}
async function workerPage(openid,role,event){
  if(role?.role!=='worker')fail('需要陪玩权限');
  const groups={chat:makeOrderChat.chatStatuses,assigned:['assigned'],serving:['serving'],completion_review:['completion_review'],review:['review'],cancel_requested:['cancel_requested'],history:['completed','cancelled'],aftercare:['aftercare','aftercare_closed']};
  const page=Number(event.page||0),filter=event.filter||'serving';
  if(!Number.isSafeInteger(page)||page<0)fail('订单页码无效');
  if(!Object.prototype.hasOwnProperty.call(groups,filter))fail('订单分类无效');
  const result=await orders.where({assignedOpenid:openid,status:db.command.in(groups[filter])}).orderBy('createdAt','desc').orderBy('_id','desc').skip(page*20).limit(21).get();
  return {items:result.data.slice(0,20).map(o=>view(o,role,openid)),hasMore:result.data.length>20,page};
}
async function dashboard(openid,role){
  if(!['worker','admin'].includes(role?.role))fail('需要员工权限');
  const queries=role.role==='admin'?{
    all:orders,pool:orders.where({status:db.command.in(['pending','confirmed'])}),
    assigned:orders.where({status:'assigned'}),serving:orders.where({status:'serving'}),
    completion_review:orders.where({status:'completion_review'}),cancel_requested:orders.where({status:'cancel_requested'}),aftercare:orders.where({status:'aftercare'}),applications:db.collection('club_worker_applications').where({status:db.command.in(['pending','assessing'])})
  }:{
    pool:orders.where({status:db.command.in(['pending','confirmed']),assignedOpenid:''}),
    poolWen:orders.where({status:db.command.in(['pending','confirmed']),assignedOpenid:'',category:'文官 · 包时娱乐'}),
    poolWu:orders.where({status:db.command.in(['pending','confirmed']),assignedOpenid:'',category:'武官 · 保底护航'}),
    assigned:orders.where({assignedOpenid:openid,status:'assigned'}),
    serving:orders.where({assignedOpenid:openid,status:'serving'}),
    completion_review:orders.where({assignedOpenid:openid,status:'completion_review'}),review:orders.where({assignedOpenid:openid,status:'review'}),
    completed:orders.where({assignedOpenid:openid,status:'completed'})
  };
  const counts={};await Promise.all(Object.entries(queries).map(async([key,query])=>{counts[key]=(await query.count()).total;}));return counts;
}
// 抢单：事务内复查状态，保证同一订单只有一个打手能抢到。
async function grab(openid,role,id,requestId){
  if(role?.role!=='worker'||role.active!==true)fail('需要陪玩权限');
  if(!/^DL_[a-zA-Z0-9_-]{10,120}$/.test(String(id||'')))fail('订单编号无效');
  if(requestId!==undefined&&!/^[a-zA-Z0-9_-]{10,64}$/.test(String(requestId)))fail('请求编号无效');
  const replay=order=>!!requestId&&order.assignedOpenid===openid&&order.grabbedBy===openid&&order.grabRequestId===requestId;
  function available(order){
    if(['pending','confirmed'].includes(order.status)&&!order.assignedOpenid)return;
    if(order.assignedOpenid===openid)fail('该订单已在你的任务中，请刷新查看');
    if(order.assignedOpenid)fail('该订单已被其他队友抢走');
    fail('该订单状态已变化，无法抢单');
  }
  const preview=await document(orders,id);
  if(!preview)fail('订单不存在');
  if(!replay(preview))available(preview);
  const existing=replay(preview)?[]:await scheduling.legacy(openid);
  return db.runTransaction(async tx=>{
    const ref=tx.collection('club_orders').doc(id);
    const order=(await ref.get()).data;if(!order)fail('订单不存在');
    if(replay(order)){
      const employee=await document(tx.collection('club_staff_roles'),openid);
      if(employee?.role!=='worker'||employee.active!==true)fail('需要陪玩权限');
      return view(order,role,openid);
    }
    available(order);
    const employee=await scheduling.reserve(tx,openid,order,existing);
    const name=employee.name||'队友';
    const now=new Date().toISOString();
    const patch={assignedOpenid:openid,playerName:name,status:'serving',grabbedAt:now,grabbedBy:openid,grabRequestId:requestId||'',updatedAt:now,history:[...order.history,{at:now,text:`${name} 抢单成功，开始服务`,actorOpenid:openid,operation:'grab',previousStatus:order.status}]};
    await ref.update({data:patch});return view({...order,...patch},role,openid);
  });
}
async function change(openid,role,id,operation,payload={}){
  if(!/^DL_[a-zA-Z0-9_-]{10,120}$/.test(String(id||'')))fail('订单编号无效');
  let target='',existing=[];
  if(operation==='transfer'){
    if(role?.role!=='admin')fail('需要管理权限');
    target=requiredText(payload.workerOpenid,80,'陪玩');
    existing=await scheduling.legacy(target);
  }
  const now=new Date().toISOString();
  await db.runTransaction(async tx=>{
    const ref=tx.collection('club_orders').doc(id);
    const result=await ref.get();const order=result.data;if(!order)fail('订单不存在');
    authorize(order,openid,role);
    const owner=order.ownerOpenid===openid;
    const admin=role?.role==='admin';
    const worker=role?.role==='worker'&&order.assignedOpenid===openid;
    let status='',text='',extra={};
    if(operation==='cancel'&&owner&&['pending','confirmed','assigned'].includes(order.status)){
      const reason=requiredText(payload.reason,200,'订单取消原因');if(reason.length<5)fail('订单取消原因至少 5 字');
      status='cancel_requested';text='客户提交取消申请：'+reason+'；等待人工审核，不自动退款';
      extra={cancelReason:reason,cancelPreviousStatus:order.status,cancelReview:''};
    }
    else if(['approve_cancel','reject_cancel'].includes(operation)&&admin&&order.status==='cancel_requested'){
      const reason=requiredText(payload.resolution,200,'订单审核说明');if(reason.length<5)fail('订单审核说明至少 5 字');
      if(operation==='approve_cancel'){status='cancelled';text='管理员同意取消：'+reason+'（不触发自动退款）';}
      else{if(!['pending','confirmed','assigned'].includes(order.cancelPreviousStatus))fail('订单原状态异常，请联系管理员');status=order.cancelPreviousStatus;text='管理员驳回取消申请：'+reason+'；恢复原订单流程';}
      extra={cancelReview:reason};
    }
    else if(operation==='complete'&&owner&&order.status==='review'){status='completed';text='客户确认服务完成';extra={completedAt:now,completionMethod:'customer'};}
    else if(operation==='aftercare'&&owner&&['serving','completion_review','review','completed'].includes(order.status)){
      const reason=requiredText(payload.reason,200,'售后原因');if(reason.length<5)fail('售后原因至少 5 字');
      status='aftercare';text='客户申请售后：'+reason;extra={aftercareReason:reason,confirmationDeadline:null};
    }
    else if(operation==='resolve'&&admin&&order.status==='aftercare'){
      const resolution=requiredText(payload.resolution,200,'售后处理结果');if(resolution.length<5)fail('处理结果至少 5 字');
      status='aftercare_closed';text='客服记录处理结果：'+resolution+'（未触发资金退款）';extra.resolution=resolution;
    }
    else if(operation==='transfer'&&admin&&['assigned','serving'].includes(order.status)){
      const reason=requiredText(payload.reason,200,'转单原因');if(reason.length<5)fail('转单原因至少 5 字');
      if(order.assignedOpenid!==payload.expectedAssignedOpenid||order.status!==payload.expectedStatus)fail('订单已变化，请刷新后再转单');
      if(target===order.assignedOpenid)fail('陪玩与当前打手相同');
      const next=await scheduling.reserve(tx,target,order,existing);
      await scheduling.release(tx,order.assignedOpenid,id);
      status='assigned';extra={assignedOpenid:target,playerName:next.name,chatAssignmentVersion:(order.chatAssignmentVersion??0)+1,grabRequestId:'',grabbedBy:'',grabbedAt:null};
      text=`管理员将订单从 ${order.playerName} 转给 ${next.name}：${reason}；等待新打手确认开工`;
    }
    // 遗留兼容：抢单制上线前已派单的订单仍可由原打手开工。
    else if(operation==='accept'&&worker&&order.status==='assigned'){status='serving';text=`${order.playerName} 已接单并开始服务`;}
    else if(operation==='finish'&&worker&&order.status==='serving'){
      extra=completion.submit(order,openid,payload);status='completion_review';text='打手提交完结图片，等待客服审核';
    }
    else if(['approve_finish','reject_finish'].includes(operation)&&admin&&order.status==='completion_review'){
      const approved=operation==='approve_finish';extra=completion.review(order,openid,payload,approved);
      Object.assign(extra,approved?autoCompletion.start(extra.completionSubmission):{confirmationDeadline:null,confirmationSubmissionId:null});
      status=approved?'review':'serving';text=(approved?'客服通过完结审核，等待老板确认：':'客服退回完结申请，请补充图片后重新提交：')+extra.completionSubmission.reviewReason;
      if(approved)text+='；24 小时内未确认且未申请售后，订单将自动完成';
    }
    else fail('当前身份或订单状态不允许此操作');
    if(status==='completed'){
      const workerSettlement=await settlement.credit(tx,order,now);
      if(workerSettlement){extra.workerSettlement=workerSettlement;text+='，打手收入已入账';}
    }
    if(['cancelled','completed','aftercare','aftercare_closed'].includes(status))await scheduling.release(tx,order.assignedOpenid,id);
    await ref.update({data:{...extra,status,updatedAt:now,history:[...order.history,{at:now,text,actorOpenid:openid,operation,previousStatus:order.status,...(operation==='transfer'?{fromWorker:order.assignedOpenid,toWorker:target}:{})}]}});
  });
  const order=await document(orders,id);return view(order,role,openid);
}
exports.main=async(event={})=>{
  const openid=cloud.getWXContext().OPENID;
  // Client-supplied event fields alone never grant scheduler access.
  if(event.Type==='Timer'&&event.TriggerName==='autoCompleteOrders'){
    if(openid)return {ok:false,error:'无权调用定时任务'};
    return {ok:true,data:await autoCompletion.sweep()};
  }
  if(!openid)return {ok:false,error:'无法获取微信身份，请在小程序中重新进入'};
  try{
    const role=await roleFor(openid);
    const active=role?.active===true?role:null;
    let data;
    switch(event.action){
      case 'myStatus':data={role:active?role.role:'customer',openid,cancellationReviewEnabled:true,completionEvidenceEnabled:true,evidenceRetryEnabled:true,workerProfileEnabled:true,orderChatEnabled:true,workerAssessmentEnabled:true,productManagementEnabled:true,autoCompletionHours:24,...(active?.role==='worker'?{acceptingOrders:active.acceptingOrders!==false,workerProfile:await workerProfile.present(active)}:{})};break;
      case 'rankings':data=await rankings(event);break;
      case 'workerProfileGet':case 'workerProfileSave':data=await workerProfile.handle(event,openid,active);break;
      case 'payoutGet':case 'payoutSubmit':case 'payoutImage':case 'payoutList':case 'payoutReview':data=await payoutProfiles(event,openid,active);break;
      case 'workerWallet':case 'workerSettlements':case 'withdrawSubmit':case 'withdrawList':case 'withdrawReview':data=await settlement.handle(event,openid,active);break;
      case 'productList':case 'productGet':case 'productSave':case 'productInitialize':case 'productImageUpload':case 'productImageRemove':data=await products.handle(event,openid,active);break;
      case 'submitFeedback':case 'feedbackList':case 'replyFeedback':data=await feedback(event,openid,active);break;
      case 'staffList':case 'setWorkerAvailability':data=await staffManagement(event,openid,active);break;
      case 'workerPage':data=await workerPage(openid,active,event);break;
      case 'dashboard':data=await dashboard(openid,active);break;
      case 'workers':{
        if(active?.role!=='admin')fail('需要管理权限');
        const page=Number(event.page||0);if(!Number.isSafeInteger(page)||page<0)fail('陪玩页码无效');
        const result=await staff.where({role:'worker',active:true}).orderBy('_id','asc').skip(page*20).limit(21).get();
        data={items:result.data.slice(0,20).map(w=>({openid:w._id,name:w.name,category:w.category||'未标注',acceptingOrders:w.acceptingOrders!==false})),hasMore:result.data.length>20};break;
      }
      case 'create':data=await create(openid,event.input);break;
      case 'bookingWorkers':{
        const product=await products.handle({action:'productGet',id:event.serviceId},openid,active);
        if(product.soldOut)fail('商品库存不足');
        data=await bookingWorkers.list(openid,event,product);break;
      }
      case 'pool':data=await pool(active,event);break;
      case 'list':data=await list(openid,active,event.scope);break;
      case 'listPage':data=await listPage(active,event);break;
      case 'customerPage':data=await customerPage(openid,event);break;
      case 'customerSummary':data=await customerSummary(openid);break;
      case 'myApplication':case 'applyWorker':case 'applicationList':case 'scheduleAssessment':case 'reviewApplication':data=await onboarding(event,openid,active);break;
      case 'get':{
        let order=await document(orders,String(event.id||''));
        if(!order){data=null;break;}
        const access=authorize(order,openid,active);
        if(order.status==='review'&&await autoCompletion.complete(order._id))order=await document(orders,order._id);
        let assignedProfile;
        if(order.assignedOpenid){
          // Only participants and administrators pass the order authorization above.
          try{
            const employee=await roleFor(order.assignedOpenid);
            if(employee?.role==='worker'&&employee.active===true){
              const {name,category,avatarUrl}=await workerProfile.present(employee);
              assignedProfile={name,category,avatarUrl};
            }
          }catch(error){console.error('order worker card',error.message);}
        }
        data={...view(order,access==='worker'?active:null,openid),...(assignedProfile?{assignedProfile}:{}),serverNow:Date.now()};break;
      }
      case 'orderChatRead':case 'orderChatSend':data=await orderChat(event,openid,active);break;
      case 'change':data=await change(openid,active,event.id,event.operation,event.payload||{});break;
      case 'grab':data=await grab(openid,active,String(event.id||''),event.requestId);break;
      case 'evidenceUpload':case 'evidenceRemove':case 'evidencePreview':data=await completion.handle(event,openid,active);break;
      default:fail('未知操作');
    }
    return {ok:true,data};
  }catch(e){console.error('clubService',event.action,e);return {ok:false,error:e.message&&/^(头像|昵称|资料|收款|提现|预约|项目|商品|请选择|请填写|请先|请求|订单|无权|需要|未知|该时段|该预约|该订单|当前身份|陪玩|游戏昵称|游戏 ID|联系方式|备注|售后|处理结果|申请|审核|考核|排行榜|反馈|转单|完结|聊天|你在该时段)/.test(e.message)?e.message:'云服务暂时不可用，请稍后重试'};}
};
