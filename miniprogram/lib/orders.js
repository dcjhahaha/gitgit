const wallet=require('./wallet');
const confirmationClock=require('./confirmation-clock');
const {beijingTime}=require('./time');
const grabRequests=new Map();
const uploadRetry=require('./upload-retry');
const labels={pending:'待抢单',confirmed:'待抢单',assigned:'待开工',serving:'服务中',completion_review:'待客服完结审核',review:'待老板确认',completed:'已完成',cancel_requested:'取消审核中',cancelled:'已取消',aftercare:'售后处理中',aftercare_closed:'售后已处理'};
function money(cents){return (Number(cents)/100).toFixed(2);}
function dateKey(d=new Date()){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function timeText(t){return beijingTime(t);}
function decorate(o){return {...o,displayOrderNo:o.orderNo||o._id||o.id,confirmationDeadlineText:o.status==='review'&&o.confirmationPolicyVersion===1?confirmationClock.deadlineText(o.confirmationDeadline):'',id:o._id||o.id,workerNetText:o.workerEstimate?wallet.coinText(o.workerEstimate.net):'',statusLabel:o.status==='completed'&&o.completionMethod==='timeout'?'已自动完成':labels[o.status]||o.status,totalText:money(o.total),coinText:wallet.coinText(o.total),currencyName:wallet.currencyName,paymentLabel:o.paymentMode==='test_reservation'?'测试预约 · 未扣币':'预约报价 · 未付款',createdText:timeText(o.createdAt),history:(o.history||[]).map(h=>({...h,timeText:timeText(h.at)}))};}
async function call(action,data={}){
  if(!getApp().globalData.cloudReady)throw Error('请先配置云开发环境 ID');
  const result=await wx.cloud.callFunction({name:'clubService',data:{action,...data}});
  const value=result.result;
  if(!value||!value.ok){const error=Error(value?.error||'云服务暂时不可用，请稍后重试');error.requestId=result.requestID||result.requestId||'';error.action=action;throw error;}
  return value.data;
}
async function list(scope='customer'){return (await call('list',{scope})).map(decorate);}
async function get(id){const result=await call('get',{id});return result?decorate(result):null;}
async function create(input){const result=await call('create',{input:{serviceId:input.serviceId,productVersion:input.productVersion,hours:input.hours,platform:input.platform,date:input.date,slot:input.slot,nickname:input.nickname,gameId:input.gameId,note:input.note,consent:input.consent,requestId:input.requestId,...(input.preferredWorkerId?{preferredWorkerId:input.preferredWorkerId}:{})}});return decorate(result);}
const bookingWorkers=(serviceId,page=0)=>call('bookingWorkers',{serviceId,page});
async function change(id,operation,payload={}){return decorate(await call('change',{id,operation,payload}));}
async function myStatus(){return call('myStatus');}
async function pool(page=0,category='all'){const result=await call('pool',{page,category});return {...result,items:result.items.map(decorate)};}
async function grab(id){
  if(!grabRequests.has(id))grabRequests.set(id,'grab_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12));
  const requestId=grabRequests.get(id);
  const result=decorate(await call('grab',{id,requestId}));
  grabRequests.delete(id);return result;
}
async function listPage(filter='all',page=0,keyword='',searchBy='id'){const result=await call('listPage',{filter,page,keyword,searchBy});return {...result,items:result.items.map(decorate)};}
const myApplication=()=>call('myApplication');
const applyWorker=input=>call('applyWorker',{input});
const applicationList=(status,page)=>call('applicationList',{status,page});
const reviewApplication=(id,decision,reason,expectedVersion,expectedAssessmentId)=>call('reviewApplication',{id,decision,reason,expectedVersion,expectedAssessmentId});
const scheduleAssessment=(id,instructions,expectedVersion,expectedAssessmentId)=>call('scheduleAssessment',{id,instructions,expectedVersion,expectedAssessmentId});
const rankings=(category='all')=>call('rankings',{category});
const workers=(page=0)=>call('workers',{page});
async function customerPage(filter='all',page=0){const result=await call('customerPage',{filter,page});return {...result,items:result.items.map(decorate)};}
const customerSummary=()=>call('customerSummary');
async function workerPage(filter='serving',page=0){const result=await call('workerPage',{filter,page});return {...result,items:result.items.map(decorate)};}
const dashboard=()=>call('dashboard');
const staffList=page=>call('staffList',{page});
const setWorkerAvailability=(id,acceptingOrders,expectedAcceptingOrders,reason)=>call('setWorkerAvailability',{id,acceptingOrders,expectedAcceptingOrders,reason});
const evidenceUpload=(id,base64,requestId,{retry=false,onRetry}={})=>{
  const send=()=>call('evidenceUpload',{id,base64,...(requestId?{requestId}:{})});
  return retry&&requestId?uploadRetry.onceMore(send,onRetry):send();
};
const evidenceRemove=(id,evidenceId)=>call('evidenceRemove',{id,evidenceId});
const evidencePreview=id=>call('evidencePreview',{id});
const submitFeedback=(content,requestId)=>call('submitFeedback',{content,requestId});
const feedbackList=(scope='mine',page=0)=>call('feedbackList',{scope,page});
const replyFeedback=(id,reply,expectedUpdatedAt)=>call('replyFeedback',{id,reply,expectedUpdatedAt});
async function orderChatRead(id,before){return call('orderChatRead',before==null?{id}:{id,before});}
async function orderChatSend(id,text,requestId,assignmentVersion){return call('orderChatSend',{id,text,requestId,assignmentVersion});}
module.exports={orderChatRead,orderChatSend,timeText,submitFeedback,feedbackList,replyFeedback,scheduleAssessment,rankings,evidenceUpload,evidenceRemove,evidencePreview,money,dateKey,list,get,create,change,myStatus,pool,grab,labels,listPage,myApplication,applyWorker,applicationList,reviewApplication,workers,bookingWorkers,customerPage,customerSummary,workerPage,dashboard,staffList,setWorkerAvailability};
