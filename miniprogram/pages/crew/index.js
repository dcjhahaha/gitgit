const api=require('../../lib/orders');
Page({
  data:{role:'',loading:true,error:'',acceptingOrders:true,displayName:'',avatarUrl:'',workerCategory:''},
  onShow(){return this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  async refresh(){
    const request=this.request=(this.request||0)+1;
    this.setData({loading:true,error:'',role:'',displayName:'',avatarUrl:'',workerCategory:''});
    try{
      const identity=await api.myStatus();
      if(request!==this.request)return;
      const role=identity.role||'customer';
      const profile=role==='worker'?identity.workerProfile:null;
      this.setData({
        role,acceptingOrders:identity.acceptingOrders!==false,
        displayName:role==='worker'?(profile?.name||'俱乐部打手'):'',
        avatarUrl:profile?.avatarUrl||'',workerCategory:profile?.category||''
      });
    }catch(e){
      if(request===this.request)this.setData({error:e.message||'身份加载失败，请重试'});
    }finally{
      if(request===this.request)this.setData({loading:false});
    }
  },
  work(){if(this.data.loading||this.data.error)return;if(this.data.role==='worker')wx.navigateTo({url:'/pages/desk/index'});else if(this.data.role==='admin')wx.navigateTo({url:'/pages/manage/index'});else if(this.data.role==='customer')wx.navigateTo({url:'/pages/join/index'});},
  editProfile(){
    if(!this.data.loading&&!this.data.error&&this.data.role==='worker')wx.navigateTo({url:'/pages/profile-edit/index'});
  },
  avatarError(){this.setData({avatarUrl:''});},
  browse(){wx.switchTab({url:'/pages/categories/index'});}
});
