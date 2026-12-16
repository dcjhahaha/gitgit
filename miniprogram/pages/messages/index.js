const api=require('../../lib/orders');

Page({
  data:{scope:'customer',worker:false,items:[],page:0,hasMore:false,loading:false,error:''},
  onShow(){return this.refresh();},
  onHide(){this.request=(this.request||0)+1;},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  async refresh(e){
    const request=this.request=(this.request||0)+1;
    const selected=e?.currentTarget?.dataset.scope;
    const scope=selected||this.data.scope;
    this.setData({scope,loading:true,error:'',items:[],page:0,hasMore:false});
    try{
      const identity=await api.myStatus();
      if(request!==this.request)return;
      const worker=identity.role==='worker';
      const preferred=selected||this.preferredScope||(worker?'worker':'customer');
      this.preferredScope=worker&&preferred==='worker'?'worker':'customer';
      this.setData({worker,scope:this.preferredScope});
      if(identity.orderChatEnabled!==true)throw Error('订单聊天暂未启用');
      await this.load(0,request);
    }catch(error){if(request===this.request)this.setData({error:error.message});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  async load(page,request){
    const result=await (this.data.scope==='worker'?api.workerPage('chat',page):api.customerPage('chat',page));
    if(request!==this.request)return;
    const seen=new Set(this.data.items.map(item=>item.id));
    const items=result.items.filter(item=>item.assignedOpenid&&!seen.has(item.id));
    this.setData({items:this.data.items.concat(items),page,hasMore:result.hasMore});
  },
  async more(){
    if(!this.data.hasMore||this.data.loading)return;
    const request=this.request;
    this.setData({loading:true,error:''});
    try{await this.load(this.data.page+1,request);}
    catch(error){if(request===this.request)this.setData({error:error.message});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  open(e){wx.navigateTo({url:'/pages/order-chat/index?id='+encodeURIComponent(e.currentTarget.dataset.id)});},
  orders(){getApp().globalData.orderFilter='all';wx.navigateTo({url:'/pages/orders/index'});}
});
