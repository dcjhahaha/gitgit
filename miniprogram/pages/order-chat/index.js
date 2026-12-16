const api=require('../../lib/orders');
const refreshMs=12000;
const denied=error=>/^无权查看|^订单接单后/.test(error.message);
const format=message=>({...message,timeText:api.timeText(message.createdAt)});

Page({
  data:{id:'',orderNo:'',serviceName:'',counterpart:'',viewer:'',canSend:false,items:[],hasMore:false,draft:'',loading:true,moreLoading:false,sending:false,error:'',moreError:'',sendError:'',newMessages:false,anchor:''},
  onLoad(options){this.setData({id:options.id||''});},
  onShow(){
    this.visible=true;
    this.refresh();
    this.timer=setInterval(()=>this.refresh(true),refreshMs);
  },
  onHide(){
    this.visible=false;
    clearInterval(this.timer);
    this.invalidateReads();
  },
  onUnload(){this.onHide();this.unloaded=true;},
  invalidateReads(){
    this.generation=(this.generation||0)+1;
    this.reading=false;
    this.setData({moreLoading:false});
  },
  manualRefresh(){return this.refresh();},
  async refresh(automatic=false){
    if(this.reading||this.data.moreLoading||this.data.sending)return;
    const generation=this.generation;
    this.reading=true;
    try{
      const result=await api.orderChatRead(this.data.id);
      if(this.generation!==generation)return;
      const previous=this.data.items;
      const previousLast=previous[previous.length-1];
      const latest=result.items.map(format);
      const overlap=latest.some(item=>item.id===previousLast?.id);
      const older=overlap?previous.filter(item=>item.sequence<latest[0].sequence):[];
      const changed=latest[latest.length-1]?.id!==previousLast?.id;
      const reassigned=this.data.assignmentVersion!=null&&this.data.assignmentVersion!==result.assignmentVersion;
      if(reassigned)this.pending=null;
      this.setData({orderNo:result.orderNo,serviceName:result.serviceName,counterpart:result.counterpart||'',viewer:result.viewer,assignmentVersion:result.assignmentVersion,canSend:result.canSend,items:older.concat(latest),hasMore:older.length?this.data.hasMore:result.hasMore,error:'',newMessages:this.data.newMessages||(automatic&&!!previousLast&&changed),...(reassigned&&this.data.draft?{sendError:'订单已转单，请确认对方后再发送。'}:{})});
      if(!automatic||!previousLast)this.toLatest();
    }catch(error){
      if(this.generation!==generation)return;
      this.setData({error:error.message,...(denied(error)?{items:[],canSend:false,hasMore:false,newMessages:false}:{})});
    }finally{
      if(this.generation===generation){this.reading=false;this.setData({loading:false});}
    }
  },
  async older(){
    if(this.reading||this.data.moreLoading||!this.data.hasMore||!this.data.items.length)return;
    const generation=this.generation;
    const first=this.data.items[0];
    this.setData({moreLoading:true,moreError:''});
    try{
      const result=await api.orderChatRead(this.data.id,first.sequence);
      if(this.generation!==generation)return;
      this.setData({items:result.items.map(format).concat(this.data.items),hasMore:result.hasMore,canSend:result.canSend,anchor:'msg-'+first.sequence});
    }catch(error){
      if(this.generation!==generation)return;
      if(denied(error))this.setData({items:[],canSend:false,hasMore:false,newMessages:false,error:error.message});
      else this.setData({moreError:error.message});
    }finally{if(this.generation===generation)this.setData({moreLoading:false});}
  },
  toLatest(){
    this.setData({anchor:'',newMessages:false},()=>{if(!this.unloaded)this.setData({anchor:'chat-bottom'});});
  },
  input(e){this.setData({draft:e.detail.value,sendError:''});},
  async send(e){
    if(this.data.sending||!this.data.canSend)return;
    const draft=e.detail.value.message;
    const text=typeof draft==='string'?draft.trim():'';
    if(!text)return;
    if(this.pending?.text!==text)this.pending={text,id:`chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,14)}`};
    this.invalidateReads();
    this.setData({sending:true,draft,sendError:''});
    try{
      const sent=format(await api.orderChatSend(this.data.id,text,this.pending.id,this.data.assignmentVersion));
      this.pending=null;
      if(!this.unloaded){
        const items=this.data.items;
        this.setData({draft:'',items:items.some(item=>item.id===sent.id)?items:items.concat(sent)});
        this.toLatest();
      }
    }catch(error){
      if(!this.unloaded){
        this.setData({sendError:error.message});
        if(denied(error))this.setData({items:[],canSend:false,hasMore:false,newMessages:false,error:error.message});
      }
    }finally{if(!this.unloaded)this.setData({sending:false});}
    if(this.visible)await this.refresh();
  }
});
