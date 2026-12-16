const catalog=require('../../lib/catalog');
const productList=require('../../lib/product-list');
const [all,wen,wu]=catalog.categories;
const stores=[{value:'',label:'全部店铺'},{value:'SY电竞',label:'SY电竞'},{value:'死爷电竞',label:'死爷电竞'},{value:'和平地铁',label:'和平地铁'}];
const mainStores=stores.slice(1,3);
const syGroups=['粉丝福利单','清图单','超爽保底单'];
const highlights=[
  {storeTag:'SY电竞',productId:'sy-newcomer',title:'今日折扣',caption:'新人体验单',tone:'wen'},
  {storeTag:'SY电竞',productId:'sy-guarantee-1000',title:'亏本甩卖',caption:'绝密保底1000W',tone:'wu'}
];
Page({
  ...productList,
  data:{
    loading:true,refreshing:false,error:'',refreshError:false,moreError:'',page:0,hasMore:false,loadingMore:false,clubName:'少羽的SY电竞',stores,storeTag:'SY电竞',
    categoryTabs:[{label:'全部服务',value:all},{label:'文官 · 娱乐',value:wen},{label:'武官 · 保底',value:wu}],
    category:all,services:[],highlights,mainStores,groups:syGroups,group:'',visibleServices:[],showContact:false
  },
  catalogChanged(services){
    const {storeTag,group}=this.data;
    const groups=new Set(storeTag==='SY电竞'?syGroups:[]);
    if(storeTag){
      for(const item of services){
        for(const tag of item.tags||[]){
          if(!stores.some(store=>store.value===tag))groups.add(tag);
        }
      }
    }
    if(group)groups.add(group);
    this.setData({groups:[...groups],visibleServices:this.matchGroup(services,group)});
    if(this.data.category===wen)return;
    const next=this.data.highlights.map(entry=>{
      if(this.data.storeTag&&this.data.storeTag!==entry.storeTag)return entry;
      const product=services.find(item=>item.id===entry.productId);
      return {...entry,product:product||null};
    });
    this.setData({highlights:next});
  },
  matchGroup(services,group){
    return group?services.filter(item=>(item.tags||[]).includes(group)):services;
  },
  selectGroup(e){
    const group=e.currentTarget.dataset.group||'';
    if(group===this.data.group||(group&&!this.data.groups.includes(group)))return;
    this.setData({group,visibleServices:this.matchGroup(this.data.services,group)});
  },
  openFilters(){
    wx.showActionSheet({
      itemList:this.data.categoryTabs.map(tab=>tab.label),
      success:({tapIndex})=>this.filterServices(this.data.categoryTabs[tapIndex].value)
    });
  },
  filterServices(category){
    if(!catalog.categories.includes(category))return;
    this.setData({category});
    return this.refresh({useFresh:true});
  },
  selectCategory(e){
    const category=e.currentTarget.dataset.category;
    if(category!==this.data.category)return this.filterServices(category);
  },
  selectStore(e){
    const storeTag=e.currentTarget.dataset.store||'';
    if(!stores.some(store=>store.value===storeTag)||storeTag===this.data.storeTag)return;
    this.setData({storeTag,category:all,group:''});
    return this.refresh({useFresh:true});
  },
  enterStore(e){
    this.selectStore(e);
    this.browse();
  },
  benefits(){
    wx.showModal({
      title:'老板权益',
      content:'接单后可在订单消息中联系打手。完结截图经客服审核后，你有 24 小时确认或申请售后。售后审核期间暂停自动完成。',
      confirmText:'查看订单',cancelText:'关闭',
      success:({confirm})=>{if(confirm)this.showOrders('all');}
    });
  },
  openHighlight(e){
    if(e.currentTarget.dataset.id){this.book(e);return;}
    this.selectStore(e);
    this.browse();
  },
  book(e){wx.navigateTo({url:'/pages/product/index?id='+encodeURIComponent(e.currentTarget.dataset.id)});},
  browse(){wx.pageScrollTo({selector:'#services',duration:250});},
  crew(){wx.switchTab({url:'/pages/crew/index'});},
  onPageScroll({scrollTop}){
    const showContact=scrollTop>420;
    if(this.data.showContact!==showContact)this.setData({showContact});
  },
  openOrders(e){
    this.showOrders(e.currentTarget.dataset.filter||'all');
  },
  showOrders(filter){
    getApp().globalData.orderFilter=filter;
    wx.navigateTo({url:'/pages/orders/index'});
  }
});
