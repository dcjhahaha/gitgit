const orders=require('../../lib/orders');
Page({
  data:{
    count:0,active:0,review:0,aftercare:0,role:'customer',displayName:'欢迎来到俱乐部',avatarUrl:'',roleLabel:'老板',accountLabel:'正在连接微信身份',loading:true,error:'',
    orderEntries:[
      {label:'待付款',icon:'payment',action:'payment'},
      {label:'待接单',icon:'waiting',filter:'waiting'},
      {label:'服务中',icon:'service',filter:'serving'},
      {label:'待结单',icon:'finish',filter:'settlement'},
      {label:'退款 / 售后',icon:'refund',filter:'aftercare'}
    ],
    features:[
      {label:'订单投诉',icon:'support',action:'complaint'},
      {label:'领券中心',icon:'coupon',action:'planned',hint:'未开放'},
      {label:'我的优惠券',icon:'tickets',action:'planned',hint:'未开放'},
      {label:'会员等级',icon:'member',action:'planned',hint:'未开放'},
      {label:'排行榜',icon:'ranking',action:'rankings'},
      {label:'我的收藏',icon:'tickets',action:'favorites'},
      {label:'福利活动',icon:'gift',action:'planned',hint:'未开放'},
      {label:'打手招募',icon:'recruit',action:'recruit'},
      {label:'意见反馈',icon:'feedback',action:'feedback'}
    ]
  },
  onShow(){this.refresh();},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  async refresh(){
    const request=this.request=(this.request||0)+1;
    this.setData({loading:true,error:'',accountLabel:'正在连接微信身份'});
    try{
      // Role access must remain usable when the independent order summary fails.
      const identity=await orders.myStatus();if(request!==this.request)return;
      const role=identity.role||'customer';
      this.setData({role,avatarUrl:role==='worker'?identity.workerProfile?.avatarUrl||'':'',displayName:role==='admin'?'俱乐部管理员':role==='worker'?(identity.workerProfile?.name||'俱乐部打手'):'老板，欢迎回来',roleLabel:role==='admin'?'管理员':role==='worker'?'打手':'老板',accountLabel:'微信身份已连接'});
      try{
        const counts=await orders.customerSummary();if(request!==this.request)return;
        this.setData({count:counts.all,active:counts.active,review:counts.review,aftercare:counts.aftercare});
      }catch(e){if(request===this.request)this.setData({error:'订单信息暂不可用，请重试。'});}
    }catch(e){if(request===this.request)this.setData({error:e.message||'连接失败，请重试',role:'customer',avatarUrl:'',displayName:'点击重新连接',roleLabel:'老板',accountLabel:'微信身份连接失败'});}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  editProfile(){if(this.data.loading)return;if(this.data.role==='worker')wx.navigateTo({url:'/pages/profile-edit/index'});else this.refresh();},
  avatarError(){this.setData({avatarUrl:''});},
  openOrders(e){getApp().globalData.orderFilter=e.currentTarget.dataset.filter||'all';wx.navigateTo({url:'/pages/orders/index'});},
  orderEntry(e){
    if(e.currentTarget.dataset.action==='payment'){wx.showModal({title:'支付暂未开通',content:'当前仅支持测试预约，未产生待付款订单。充值和扣币购买开通后会在这里展示。',showCancel:false});return;}
    this.openOrders(e);
  },
  wallet(){wx.navigateTo({url:'/pages/wallet/index'});},
  browse(){wx.switchTab({url:'/pages/home/index'});},
  desk(){if(!['admin','worker'].includes(this.data.role))return;wx.navigateTo({url:this.data.role==='admin'?'/pages/manage/index':'/pages/desk/index'});},
  join(){wx.navigateTo({url:'/pages/join/index'});},
  switchRole(){
    if(this.data.loading)return;
    const role=this.data.role;
    const itemList=role==='admin'?['老板端 · 浏览服务','管理员 · 总管理台']:role==='worker'?['老板端 · 浏览服务','打手端 · 抢单工作台']:['老板端 · 浏览服务','申请成为打手'];
    wx.showActionSheet({itemList,success:r=>{if(r.tapIndex===0)this.browse();else if(role==='customer')this.join();else this.desk();}});
  },
  feature(e){
    const {action,label}=e.currentTarget.dataset;
    if(action==='feedback'){wx.navigateTo({url:'/pages/feedback/index'});return;}
    if(action==='rankings'){wx.navigateTo({url:'/pages/rankings/index'});return;}
    if(action==='favorites'){wx.navigateTo({url:'/pages/favorites/index'});return;}
    if(action==='complaint'){getApp().globalData.orderFilter='all';wx.navigateTo({url:'/pages/orders/index'});return;}
    if(action==='recruit'){if(this.data.role==='worker')this.desk();else if(this.data.role==='admin')wx.navigateTo({url:'/pages/applications/index'});else this.join();return;}
    wx.showModal({title:label||'功能说明',content:'该功能尚未开放，开通后将在这里提供。',showCancel:false});
  },
  settings(){wx.showActionSheet({itemList:['隐私与数据说明','服务与充值规则','重新连接账号'],success:r=>{if(r.tapIndex===0)this.privacy();else if(r.tapIndex===1)wx.showModal({title:'服务与充值规则',content:'1 元 = 1 俱乐部币，充值和扣币购买暂未启用。取消订单及售后须人工审核，不自动退款。打手完结图片需客服审核，之后老板有 24 小时确认，未确认且未申请售后则自动完成。',showCancel:false});else this.refresh();}});},
  privacy(){wx.showModal({title:'隐私与数据说明',content:'通过微信身份关联账号，无需填写微信号或手机号下单。游戏昵称、预约需求、入驻资料及完结凭证用于提供服务；按订单和员工权限限制访问。',showCancel:false});}
});

