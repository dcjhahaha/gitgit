const catalog=require('../../lib/catalog');
const productList=require('../../lib/product-list');

const [all,wen,wu]=catalog.categories;
const stores=[
  {tag:'SY电竞',label:'SY电竞'},
  {tag:'死爷电竞',label:'死爷电竞'},
  {tag:'和平地铁',label:'和平地铁'},
  {tag:'',label:'全部店铺'}
];
const storeGroups={
  'SY电竞':['粉丝福利单','清图单','超爽保底单','博弈单','欧皇专区'],
  '死爷电竞':['保底单','清图单','猛攻单','保险单','收集单']
};
const serviceTypes=[
  {value:all,label:'全部'},
  {value:wen,label:'文官 · 娱乐'},
  {value:wu,label:'武官 · 保底'}
];

Page({
  ...productList,
  data:{
    stores,storeTag:stores[0].tag,serviceTypes,category:all,group:'',
    groups:storeGroups[stores[0].tag],services:[],visibleServices:[],listVersion:0,
    loading:true,refreshing:false,loadingMore:false,pullRefreshing:false,error:'',refreshError:false,moreError:'',page:0,hasMore:false
  },
  catalogChanged(services){
    const {storeTag,group}=this.data;
    const groups=new Set(storeGroups[storeTag]||[]);
    if(storeTag){
      for(const item of services){
        for(const tag of item.tags||[]){
          if(!stores.some(store=>store.tag===tag))groups.add(tag);
        }
      }
    }
    if(group)groups.add(group);
    const visibleServices=group?services.filter(item=>item.tags?.includes(group)):services;
    this.setData({groups:[...groups],visibleServices});
  },
  async refresh(options){
    await productList.refresh.call(this,options);
    if(this.data.group&&!this.data.visibleServices.length&&!this.data.moreError)return this.more();
  },
  selectStore(e){
    const storeTag=e.currentTarget.dataset.store;
    if(storeTag===this.data.storeTag||!stores.some(store=>store.tag===storeTag))return;
    this.setData({storeTag,category:all,group:'',listVersion:this.data.listVersion+1});
    return this.refresh({useFresh:true});
  },
  filter(category){
    if(!catalog.categories.includes(category))return;
    this.setData({category,group:'',listVersion:this.data.listVersion+1});
    return this.refresh({useFresh:true});
  },
  selectCategory(e){
    const category=e.currentTarget.dataset.category;
    if(category!==this.data.category)return this.filter(category);
  },
  selectGroup(e){
    const group=e.currentTarget.dataset.group||'';
    if(group===this.data.group||(group&&!this.data.groups.includes(group)))return;
    this.setData({group,listVersion:this.data.listVersion+1,moreError:''});
    this.catalogChanged(this.data.services);
    if(group&&!this.data.visibleServices.length)return this.more();
  },
  more(){
    if(this.data.loading||this.data.refreshing||!this.data.hasMore)return;
    const ticket=this.productTicket;
    if(this.groupSearch?.ticket===ticket)return this.groupSearch.promise;
    const request={ticket};
    this.groupSearch=request;
    request.promise=this.loadMatches(ticket).finally(()=>{
      if(this.groupSearch===request)this.groupSearch=null;
    });
    return request.promise;
  },
  async loadMatches(ticket){
    // A shop group may have no rows in the first few catalog pages.
    do {
      const {page,group,visibleServices}=this.data;
      await productList.more.call(this);
      if(ticket!==this.productTicket||page===this.data.page)return;
      if(!this.data.group)return;
      if(group===this.data.group&&this.data.visibleServices.length>visibleServices.length)return;
      if(group!==this.data.group&&this.data.visibleServices.length)return;
    }while(this.data.hasMore);
  },
  loadOnScroll(){
    if(!this.data.error&&!this.data.refreshError&&!this.data.moreError)return this.more();
  },
  async refreshList(){
    if(this.data.pullRefreshing)return;
    this.setData({pullRefreshing:true});
    try{await this.refresh();}
    finally{this.setData({pullRefreshing:false});}
  },
  join(){
    wx.switchTab({url:'/pages/crew/index'});
  },
  open(e){
    const id=e.currentTarget.dataset.id;
    if(this.data.visibleServices.some(item=>item.id===id))wx.navigateTo({url:'/pages/product/index?id='+encodeURIComponent(id)});
  }
});
