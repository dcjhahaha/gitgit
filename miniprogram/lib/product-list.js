const products=require('./products');
const wallet=require('./wallet');
const freshnessMs=60*1000;

const priced=items=>items.map(item=>({...item,coinText:wallet.coinText(item.price)}));
const viewData=({services,page,hasMore})=>({services,page,hasMore});

async function reload(page,request,category,storeTag,hasCachedView){
  try{
    const result=await products.list(category,0,'public',storeTag);
    if(page.productRefresh!==request)return;
    const entry={services:priced(result.items),page:0,hasMore:result.hasMore,loadedAt:Date.now()};
    page.productCache.set(request.key,entry);
    page.setData(viewData(entry));
    page.catalogChanged?.(entry.services);
  }catch(error){
    if(page.productRefresh!==request)return;
    page.setData(hasCachedView?{refreshError:true}:{error:error.message||'暂时无法加载商品'});
  }finally{
    if(page.productRefresh===request){
      page.productRefresh=null;
      page.setData({loading:false,refreshing:false});
    }
  }
}

module.exports={
  refresh({useFresh=false}={}){
    const {category,storeTag}=this.data;
    const key=JSON.stringify([storeTag||'',category]);
    if(this.productRefresh?.key===key)return this.productRefresh.promise;
    if(!this.productCache)this.productCache=new Map();
    const cached=this.productCache.get(key);
    if(this.productViewKey!==key){
      this.productViewKey=key;
      this.productRefresh=null;
      this.productTicket=(this.productTicket||0)+1;
      const entry=cached||{services:[],page:0,hasMore:false};
      this.setData({...viewData(entry),loading:!cached,refreshing:false,loadingMore:false,error:'',refreshError:false,moreError:''});
      this.catalogChanged?.(entry.services);
    }
    if(cached&&useFresh&&Date.now()-cached.loadedAt<freshnessMs)return;

    this.productTicket=(this.productTicket||0)+1;
    this.setData({loading:!cached,refreshing:!!cached,loadingMore:false,error:'',refreshError:false,moreError:''});
    const request={key};
    this.productRefresh=request;
    request.promise=reload(this,request,category,storeTag,!!cached);
    return request.promise;
  },
  async more(){
    if(this.data.loading||this.data.refreshing||this.data.loadingMore||!this.data.hasMore)return;
    const key=this.productViewKey,ticket=this.productTicket,page=this.data.page+1;
    const {category,storeTag}=this.data;
    this.setData({loadingMore:true,moreError:''});
    try{
      const result=await products.list(category,page,'public',storeTag);
      if(ticket!==this.productTicket)return;
      const previous=this.productCache.get(key);
      const ids=new Set(previous.services.map(item=>item.id));
      const services=previous.services.concat(priced(result.items.filter(item=>!ids.has(item.id))));
      const next={...previous,services,page,hasMore:result.hasMore};
      this.productCache.set(key,next);
      this.setData(viewData(next));
      this.catalogChanged?.(services);
    }catch(error){
      if(ticket===this.productTicket)this.setData({moreError:error.message||'暂时无法加载更多商品'});
    }finally{
      if(ticket===this.productTicket)this.setData({loadingMore:false});
    }
  },
  onShow(){return this.refresh({useFresh:true});},
  async onPullDownRefresh(){try{await this.refresh();}finally{wx.stopPullDownRefresh();}},
  onReachBottom(){this.more();}
};
