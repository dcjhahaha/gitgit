const orders=require('../../lib/orders');
const filters=[{id:'assigned',name:'待开工'},{id:'serving',name:'服务中'},{id:'completion_review',name:'完结审核'},{id:'review',name:'老板确认'},{id:'cancel_requested',name:'取消审核'},{id:'history',name:'历史'},{id:'aftercare',name:'售后'}];
Page({
  data:{role:'',items:[],filters,filter:'serving',category:'all',metrics:{pool:0,assigned:0,serving:0,review:0,completed:0},
    features:[{label:'收款资料',icon:'payment',action:'payout'},{label:'打手等级',icon:'member',action:'planned',hint:'未开放'},{label:'打手排行',icon:'ranking',action:'rankings'},{label:'打手客服',icon:'support',action:'support'},{label:'编辑资料',icon:'recruit',action:'profile'},{label:'接单须知',icon:'tickets',action:'rules'},{label:'我的任务',icon:'service',action:'tasks'},{label:'打手活动',icon:'gift',action:'planned',hint:'未开放'},{label:'保证金',icon:'payment',action:'planned',hint:'未开放'},{label:'意见反馈',icon:'feedback',action:'feedback'},{label:'历史订单',icon:'finish',action:'history'}],
    displayName:'俱乐部打手',avatarUrl:'',workerCategory:'',acceptingOrders:true,page:0,hasMore:false,confirming:false,busy:false,loading:true,loadingMore:false,error:'',moreError:''},
  onShow(){this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  onReachBottom(){this.more();},
  async refresh(){
    const request=this.request=(this.request||0)+1,filter=this.data.filter,category=this.data.category;
    this.setData({loading:true,loadingMore:false,error:'',moreError:'',items:[],page:0,hasMore:false});
    try{
      const identity=await orders.myStatus();
      if(identity.role!=='worker')throw Error('抢单大厅仅对已开通接单权限的队友开放，请联系俱乐部管理员。');
      const [metrics,result]=await Promise.all([orders.dashboard(),orders.workerPage(filter,0)]);
      if(request!==this.request)return;
      this.setData({role:'worker',displayName:identity.workerProfile?.name||'俱乐部打手',avatarUrl:identity.workerProfile?.avatarUrl||'',workerCategory:identity.workerProfile?.category||'',metrics,acceptingOrders:identity.acceptingOrders!==false,items:result.items,hasMore:result.hasMore});
      wx.setNavigationBarTitle({title:'打手工作台'});
    }catch(e){if(request===this.request)this.setData({items:[],role:'',error:e.message||'暂时无法加载，请重试'});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  async select(e){if(this.data.busy||this.data.confirming)return;const filter=e.currentTarget.dataset.id;if(!filters.some(f=>f.id===filter))return;this.setData({filter,category:'all'});await this.refresh();this.scrollTasks();},
  openHall(e){
    if(this.data.busy||this.data.confirming)return;
    const category=e.currentTarget.dataset.category;
    if(!['all','wen','wu'].includes(category))return;
    wx.navigateTo({url:'/pages/hall/index?category='+category});
  },
  scrollTasks(){if(!this.data.loading&&!this.data.error&&wx.pageScrollTo)wx.pageScrollTo({selector:'#desk-tasks',duration:250});},
  wallet(){wx.navigateTo({url:'/pages/worker-wallet/index'});},
  feature(e){
    if(this.data.busy||this.data.confirming)return;
    const {action,label}=e.currentTarget.dataset;
    if(action==='rankings'){wx.navigateTo({url:'/pages/rankings/index'});return;}
    if(action==='feedback'){wx.navigateTo({url:'/pages/feedback/index'});return;}
    if(action==='payout'){wx.navigateTo({url:'/pages/payout/index'});return;}
    if(action==='profile'){this.editProfile();return;}
    if(action==='tasks'||action==='history')return this.select({currentTarget:{dataset:{id:action==='tasks'?'serving':'history'}}});
    const content=action==='rules'?'抢单前核对预约时段和需求。客服审核后，老板有 24 小时确认。实收订单完成后，扣除俱乐部抽佣再入账。':'该功能尚未开放。';
    wx.showModal({title:label||'功能说明',content,showCancel:false});
  },
  editProfile(){if(!this.data.busy&&!this.data.confirming)wx.navigateTo({url:'/pages/profile-edit/index'});},
  avatarError(){this.setData({avatarUrl:''});},
  async more(){
    if(this.data.busy||this.data.confirming||this.data.loading||this.data.loadingMore||!this.data.hasMore)return;
    const request=this.request,filter=this.data.filter,category=this.data.category,page=this.data.page+1;
    this.setData({loadingMore:true,moreError:''});
    try{
      const result=await orders.workerPage(filter,page);
      if(request!==this.request)return;
      const seen=new Set(this.data.items.map(o=>o.id));
      this.setData({items:this.data.items.concat(result.items.filter(o=>!seen.has(o.id))),hasMore:result.hasMore,page});
    }catch(e){if(request===this.request)this.setData({moreError:e.message});}
    finally{if(request===this.request)this.setData({loadingMore:false});}
  },
  async perform(id,operation,payload){
    if(this.data.busy||this.data.confirming)return;
    this.setData({busy:true});
    try{await orders.change(id,operation,payload);await this.refresh();wx.showToast({title:'已更新',icon:'success'});}
    catch(e){wx.showToast({title:e.message,icon:'none'});}
    finally{this.setData({busy:false});}
  },
  act(e){
    if(this.data.busy||this.data.confirming)return;
    const {id,action} = e.currentTarget.dataset;
    if(action==='finish'){wx.navigateTo({url:'/pages/detail/index?id='+id});return;}
    const messages = {
      finish:['提交服务完成？','提交后等待老板确认。订单金额是服务报价，不代表你的结算收入。'],
      accept:['开始服务？','请先核对预约时间和需求，确认可以开始。']
    };
    if(!messages[action])return;
    this.setData({confirming:true});
    wx.showModal({title:messages[action][0],content:messages[action][1],success:r=>{this.setData({confirming:false});if(r.confirm)this.perform(id,action,{});},fail:()=>this.setData({confirming:false})});
  },
  open(e){wx.navigateTo({url:'/pages/detail/index?id='+e.currentTarget.dataset.id});},
  customer(){wx.switchTab({url:'/pages/home/index'});}
});
