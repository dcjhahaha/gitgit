const api=require('../../lib/orders');
const filters=[{id:'all',name:'全部'},{id:'pool',name:'待抢单'},{id:'assigned',name:'待开工'},{id:'serving',name:'服务中'},{id:'completion_review',name:'完结审核'},{id:'review',name:'老板确认'},{id:'cancel_requested',name:'取消审核'},{id:'history',name:'已结束'},{id:'aftercare',name:'售后'}];
Page({
  payouts(){wx.navigateTo({url:'/pages/payout-review/index'});},
  withdrawals(){wx.navigateTo({url:'/pages/worker-wallet/index?mode=review'});},
  data:{searchTypes:['订单编号','老板昵称','联系方式'],searchFields:['id','nickname','contact'],searchIndex:0,keyword:'',searchKeyword:'',searchBy:'id',summary:null,summaryError:'',items:[],filter:'all',filters,page:0,hasMore:false,loading:true,error:'',busy:false,confirming:false,selected:null,reason:'',workers:[],workerPage:0,workerMore:false,workerLoading:false,workerError:''},
  onShow(){this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  searchInput(e){this.setData({keyword:e.detail.value});},
  searchType(e){this.setData({searchIndex:Number(e.detail.value)});},
  search(){this.setData({searchKeyword:this.data.keyword.trim(),searchBy:this.data.searchFields[this.data.searchIndex]});return this.refresh();},
  clearSearch(){this.setData({keyword:'',searchKeyword:''});return this.refresh();},
  products(){wx.navigateTo({url:'/pages/products/index'});},
  feedback(){wx.navigateTo({url:'/pages/feedback/index'});},
  staff(){wx.navigateTo({url:'/pages/staff/index'});},
  async loadSummary(){const ticket=this.summaryRequest=(this.summaryRequest||0)+1;this.setData({summaryError:''});try{const summary=await api.dashboard();if(ticket===this.summaryRequest)this.setData({summary});}catch(e){if(ticket===this.summaryRequest)this.setData({summary:null,summaryError:e.message});}},
  async refresh(){this.workerRequest=(this.workerRequest||0)+1;this.setData({items:[],page:0,hasMore:false,selected:null});await Promise.all([this.load(false),this.loadSummary()]);},
  async load(append){
    const request=this.request=(this.request||0)+1;
    const page=append?this.data.page+1:0;
    this.setData({loading:true,error:''});
    try{const result=await api.listPage(this.data.filter,page,this.data.searchKeyword,this.data.searchBy);if(request!==this.request)return;
      const items=append?this.data.items.concat(result.items):result.items;
      this.setData({items:items.filter((item,index)=>items.findIndex(x=>x.id===item.id)===index),page,hasMore:result.hasMore});
    }catch(e){if(request===this.request)this.setData({error:e.message});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  select(e){if(this.data.busy||this.data.confirming)return;this.setData({filter:e.currentTarget.dataset.id});this.refresh();},
  openQueue(e){
    if(this.data.busy||this.data.confirming)return;
    const filter=e.currentTarget.dataset.id;
    if(!filters.some(item=>item.id===filter))return;
    this.setData({filter,keyword:'',searchKeyword:''});
    this.refresh();
    wx.pageScrollTo({selector:'#order-queue',duration:250});
  },
  more(){if(!this.data.loading&&this.data.hasMore)this.load(true);},
  applications(){wx.navigateTo({url:'/pages/applications/index'});},
  open(e){wx.navigateTo({url:'/pages/detail/index?id='+e.currentTarget.dataset.id});},
  async perform(id,operation,payload={}){
    if(this.data.busy)return;
    this.setData({busy:true});
    try{await api.change(id,operation,payload);await this.refresh();wx.showToast({title:'操作已完成',icon:'success'});}
    catch(e){wx.showToast({title:e.message,icon:'none'});}
    finally{this.setData({busy:false});}
  },
  act(e){
    if(this.data.busy||this.data.confirming)return;
    const {id,action}=e.currentTarget.dataset;
    if(action==='transfer'){
      const selected=this.data.items.find(o=>o.id===id);if(!selected)return;
      this.setData({selected,reason:'',workers:[],workerPage:0,workerMore:false});this.loadWorkers(false);return;
    }
    if(!['resolve','approve_cancel','reject_cancel'].includes(action))return;
    this.setData({confirming:true});
    wx.showModal({title:action==='resolve'?'记录售后处理结果':action==='approve_cancel'?'同意取消订单？':'驳回取消申请？',content:'处理结果会写入订单进度，不会自动退款。',editable:true,placeholderText:'审核说明至少 5 字',success:r=>{this.setData({confirming:false});if(r.confirm)this.perform(id,action,{resolution:r.content});},fail:()=>this.setData({confirming:false})});
  },
  async loadWorkers(append=false){
    const selected=this.data.selected;if(!selected)return;
    const ticket=this.workerRequest=(this.workerRequest||0)+1;
    const page=append===true?this.data.workerPage+1:0;
    this.setData({workerLoading:true,workerError:''});
    try{const result=await api.workers(page);if(ticket!==this.workerRequest)return;
      const next=result.items.filter(w=>w.openid!==selected.assignedOpenid&&w.openid!==selected.ownerOpenid&&w.acceptingOrders!==false);
      this.setData({workers:append===true?this.data.workers.concat(next):next,workerMore:result.hasMore,workerPage:page});
    }catch(e){if(ticket===this.workerRequest)this.setData({workerError:e.message});}
    finally{if(ticket===this.workerRequest)this.setData({workerLoading:false});}
  },
  moreWorkers(){if(!this.data.workerLoading&&this.data.workerMore)this.loadWorkers(true);},
  reasonInput(e){this.setData({reason:e.detail.value});},
  closeSheet(){if(this.data.busy||this.data.confirming)return;this.workerRequest=(this.workerRequest||0)+1;this.setData({selected:null});},
  openChat(e){wx.navigateTo({url:'/pages/order-chat/index?id='+encodeURIComponent(e.currentTarget.dataset.id)});},
  transfer(e){
    if(this.data.busy||this.data.confirming||!this.data.selected)return;
    const worker=this.data.workers.find(w=>w.openid===e.currentTarget.dataset.openid);if(!worker)return;
    const order=this.data.selected,reason=this.data.reason.trim();
    if(reason.length<5){wx.showToast({title:'转单原因至少填写 5 字',icon:'none'});return;}
    this.setData({confirming:true});
    wx.showModal({title:'确认转给 '+worker.name+'？',content:'原打手将失去订单权限，新打手需要确认开工。请先协调已完成的服务和交接内容。',success:r=>{this.setData({confirming:false});if(r.confirm)this.perform(order.id,'transfer',{workerOpenid:worker.openid,reason,expectedAssignedOpenid:order.assignedOpenid,expectedStatus:order.status});},fail:()=>this.setData({confirming:false})});
  }
});
