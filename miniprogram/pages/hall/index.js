const orders=require('../../lib/orders');
const categories=['all','wen','wu'];
Page({
  data:{category:'all',items:[],metrics:{},acceptingOrders:true,loading:true,loadingMore:false,busy:false,confirming:false,error:'',moreError:'',page:0,hasMore:false,updatedText:'',claimedId:''},
  onLoad(options={}){this.setData({category:categories.includes(options.category)?options.category:'all'});},
  onShow(){if(!this.data.busy&&!this.data.confirming)return this.refresh();},
  onUnload(){this.request=(this.request||0)+1;this.unloaded=true;},
  async onPullDownRefresh(){try{if(!this.data.busy&&!this.data.confirming)await this.refresh();}finally{wx.stopPullDownRefresh();}},
  onReachBottom(){return this.more();},
  manualRefresh(){if(this.data.loading||this.data.busy||this.data.confirming)return;return this.refresh();},
  async selectCategory(e){
    const category=e.currentTarget.dataset.category;
    if(!categories.includes(category)||category===this.data.category||this.data.busy||this.data.confirming)return;
    this.setData({category,claimedId:''});
    wx.pageScrollTo({scrollTop:0,duration:0});
    return this.refresh();
  },
  async refresh(){
    if(this.unloaded)return;
    const request=this.request=(this.request||0)+1,category=this.data.category;
    this.setData({loading:true,loadingMore:false,error:'',moreError:'',items:[],metrics:{},page:0,hasMore:false});
    try{
      const identity=await orders.myStatus();
      if(request!==this.request)return;
      if(identity.role!=='worker')throw Error('抢单大厅仅对已开通接单权限的队友开放，请联系俱乐部管理员。');
      this.loadMetrics(request);
      const result=await orders.pool(0,category);
      if(request!==this.request)return;
      const updatedText=new Date(Date.now()+8*3600000).toISOString().slice(11,19);
      this.setData({items:result.items,hasMore:result.hasMore,acceptingOrders:identity.acceptingOrders!==false,updatedText});
    }catch(e){if(request===this.request)this.setData({error:e.message||'暂时无法加载，请重试'});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  async loadMetrics(request){
    try{
      const metrics=await orders.dashboard();
      if(request===this.request)this.setData({metrics});
    }catch{
      // Summary counts are optional. The order list has its own error and retry.
    }
  },
  async more(){
    if(this.data.loading||this.data.loadingMore||this.data.busy||this.data.confirming||!this.data.hasMore)return;
    const request=this.request,page=this.data.page+1,category=this.data.category;
    this.setData({loadingMore:true,moreError:''});
    try{
      const result=await orders.pool(page,category);
      if(request!==this.request)return;
      const seen=new Set(this.data.items.map(o=>o.id));
      this.setData({items:this.data.items.concat(result.items.filter(o=>!seen.has(o.id))),page,hasMore:result.hasMore});
    }catch(e){if(request===this.request)this.setData({moreError:e.message||'加载失败，请重试'});}
    finally{if(request===this.request)this.setData({loadingMore:false});}
  },
  grab(e){
    if(this.data.busy||this.data.confirming||this.data.loading)return;
    if(!this.data.acceptingOrders){wx.showToast({title:'已暂停接新单，请联系管理员',icon:'none'});return;}
    const id = e.currentTarget.dataset.id;
    const item = this.data.items.find(o=>o.id===id);
    if(!item)return;
    this.setData({confirming:true});
    wx.showModal({
      title:`抢下「${item.serviceName}」？`,
      content:`${item.date} ${item.slot} · 老板 ${item.nickname}。${item.workerNetText?'预计到手 '+item.workerNetText+' 元。':''}抢单后立即进入服务中，请确认这个时段能安排。`,
      success:async r=>{
        this.setData({confirming:false});
        if(!r.confirm||this.unloaded)return;
        this.setData({busy:true});
        try{const result=await orders.grab(id);wx.showToast({title:'接单结果已确认',icon:'success'});this.showTask({...result,id});await this.refresh();}
        catch(err){
          // A transport error is not proof that the transaction failed. Reconcile with the server.
          let recovered=null;
          try{const [latest,identity]=await Promise.all([orders.get(id),orders.myStatus()]);if(identity.role==='worker'&&latest?.assignedOpenid===identity.openid)recovered=latest;}catch(e){}
          if(recovered){this.showTask({...recovered,id});wx.showToast({title:'订单已在你的任务中',icon:'none'});}
          else wx.showToast({title:err.message||'暂未确认结果，请刷新任务查看',icon:'none'});
          await this.refresh();
        }
        finally{if(!this.unloaded)this.setData({busy:false});}
      },fail:()=>this.setData({confirming:false})
    });
  },
  // The confirmed task remains accessible even if a later list refresh fails.
  showTask(order){if(this.unloaded)return;this.setData({claimedId:order.id});wx.navigateTo({url:'/pages/detail/index?id='+encodeURIComponent(order.id)});},
  open(e){if(!this.data.busy&&!this.data.confirming)wx.navigateTo({url:'/pages/detail/index?id='+encodeURIComponent(e.currentTarget.dataset.id)});},
  customer(){wx.switchTab({url:'/pages/home/index'});}
});
