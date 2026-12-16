const orders=require('../../lib/orders');
const evidence=require('../../lib/evidence');
const confirmationClock=require('../../lib/confirmation-clock');
const wallet=require('../../lib/wallet');
const hints={
  pending:'已进入抢单大厅，等待队友接单。',confirmed:'已进入抢单大厅，等待队友接单。',
  assigned:'订单已安排给新队友，等待确认开工。',serving:'服务进行中，祝你玩得开心。',
  completion_review:'完结图片已提交，等待客服审核。',review:'客服已通过完结审核，请核对服务内容。',completed:'感谢你的信任，期待下次一起开局。',
  cancel_requested:'取消申请已提交，等待管理员审核；不会自动退款。',cancelled:'本次预约已取消。',aftercare:'客服正在跟进你的问题。',aftercare_closed:'本次售后处理结果已记录。'
};
const controls={canChat:false,canReviewCompletion:false,finishUnavailable:false,cancelUnavailable:false,canCancel:false,canAftercare:false,canComplete:false,canGrab:false,canStart:false,canFinish:false};
Page({
  data:{confirmationActive:false,confirmationRemaining:'',confirmationDeadlineText:'',confirmationExpired:false,completionNote:'',draftImages:[],submittedImages:[],imageError:'',imagesLoading:false,uploading:false,uploadProgress:'',uploadError:'',pendingEvidence:0,evidenceRetryEnabled:false,id:'',order:null,reason:'',role:'customer',busy:false,loading:false,error:'',...controls,statusHint:'',hallPreview:false,workerAvatar:'',orderPoster:null,unitQuote:''},
  onLoad(query){this.setData({id:query.id||''});},
  onShow(){this.visible=true;if(!this.data.uploading)this.refresh();},
  onHide(){this.visible=false;this.stopCountdown();this.request=(this.request||0)+1;},
  onUnload(){this.unloaded=true;this.onHide();},
  stopCountdown(){if(this.confirmationTimer){clearInterval(this.confirmationTimer);this.confirmationTimer=null;}},
  startCountdown(order){
    this.stopCountdown();const clock=confirmationClock.snapshot(order);
    this.setData({confirmationActive:!!clock,confirmationDeadlineText:clock?confirmationClock.deadlineText(order.confirmationDeadline):'',confirmationRemaining:'',confirmationExpired:false});
    if(!clock)return;
    const update=()=>{const left=confirmationClock.remaining(clock);this.setData({confirmationRemaining:confirmationClock.text(left),confirmationExpired:left<=0});return left;};
    if(update()>0&&this.visible)this.confirmationTimer=setInterval(()=>{if(update()<=0){this.stopCountdown();if(!this.data.busy&&!this.data.loading)this.refresh();}},1000);
  },
  async onPullDownRefresh(){try{if(!this.data.uploading)await this.refresh();}finally{wx.stopPullDownRefresh();}},
  async refresh(){
    this.stopCountdown();
    const request=this.request=(this.request||0)+1;
    this.setData({loading:true,error:''});
    try{
      const [order,identity]=await Promise.all([orders.get(this.data.id),orders.myStatus()]);
      if(request!==this.request)return;
      const owner=!!order&&order.ownerOpenid===identity.openid;
      const worker=!!order&&!owner&&identity.role==='worker'&&order.assignedOpenid===identity.openid;
      const hallPreview=!!order&&!owner&&!worker&&identity.role==='worker'&&['pending','confirmed'].includes(order.status)&&!order.assignedOpenid;
      const productId=order?.serviceId||'';
      const importedShop=productId.startsWith('sy-')?'SY电竞':productId.startsWith('siye-')?'死爷电竞':'';
      const orderPoster=order?{id:productId,name:order.serviceName,pricing:order.pricing,tags:order.serviceTags||(importedShop?[importedShop]:[])}:null;
      const unitQuote=Number.isSafeInteger(order?.unitPrice)?wallet.coinText(order.unitPrice):'';
      wx.setNavigationBarTitle?.({title:hallPreview?'订单预览':'订单详情'});
      this.setData({order:order||null,role:identity.role||'customer',evidenceRetryEnabled:identity.evidenceRetryEnabled===true,hallPreview,orderPoster,unitQuote,workerAvatar:order?.assignedProfile?.avatarUrl||'',
        canChat:!!order?.assignedOpenid&&identity.orderChatEnabled===true&&(owner||worker||identity.role==='admin'),
        canCancel:owner&&identity.cancellationReviewEnabled===true&&['pending','confirmed','assigned'].includes(order.status),
        cancelUnavailable:owner&&identity.cancellationReviewEnabled!==true&&['pending','confirmed','assigned'].includes(order.status),
        canAftercare:owner&&['serving','completion_review','review','completed'].includes(order.status),
        canComplete:owner&&order.status==='review',
        canGrab:!!order&&!owner&&identity.role==='worker'&&identity.acceptingOrders!==false&&!order.assignedOpenid&&['pending','confirmed'].includes(order.status),
        canStart:worker&&order.status==='assigned',canFinish:worker&&order.status==='serving'&&identity.completionEvidenceEnabled===true,
        finishUnavailable:worker&&order.status==='serving'&&identity.completionEvidenceEnabled!==true,
        canReviewCompletion:!!order&&identity.role==='admin'&&order.status==='completion_review'&&identity.completionEvidenceEnabled===true,
        statusHint:hallPreview?'订单在接单大厅，接单后可查看游戏 ID 并联系老板。':order?.completionMethod==='timeout'&&order.status==='completed'?'确认时间已满，系统已自动完成订单；如有问题仍可申请售后。':order?(hints[order.status]||''):''});
      this.startCountdown(order);
      this.loadEvidence();
    }catch(e){if(request===this.request){this.stopCountdown();this.setData({error:e.message,order:null,role:'customer',confirmationActive:false,...controls});}}
    finally{if(request===this.request)this.setData({loading:false});}
  },
  async loadEvidence(){
    const order=this.data.order,request=this.request,ticket=this.imageTicket=(this.imageTicket||0)+1;
    this.setData({draftImages:[],submittedImages:[],imageError:'',imagesLoading:true});
    try{
      if(!order||(!(order.completionDraft||[]).length&&!(order.completionSubmission?.files||[]).length))return;
      const images=await orders.evidencePreview(this.data.id);
      if(request===this.request&&ticket===this.imageTicket)this.setData({draftImages:images.drafts,submittedImages:images.submitted});
    }catch(e){if(request===this.request&&ticket===this.imageTicket)this.setData({imageError:e.message});}
    finally{if(request===this.request&&ticket===this.imageTicket)this.setData({imagesLoading:false});}
  },
  completionInput(e){this.setData({completionNote:e.detail.value});},
  async chooseEvidence(){
    if(!this.data.canFinish||this.data.busy||this.data.uploading)return;
    if(this.evidenceQueue?.length){wx.showToast({title:'请先重试剩余图片或清除待传队列',icon:'none'});return;}
    const count=6-(this.data.order.completionDraft||[]).length;if(count<=0)return;
    this.setData({uploading:true,uploadError:''});
    try{
      const files=await evidence.choose(count);
      this.evidenceQueue=files.map(file=>({file,requestId:'evidence_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12)}));
      this.setData({pendingEvidence:this.evidenceQueue.length});await this.sendEvidenceQueue();
    }catch(e){if(!/cancel/i.test(e.errMsg||''))this.setData({uploadError:e.message||'图片选择失败，请重试'});}
    finally{if(!this.unloaded)this.setData({uploading:false,uploadProgress:''});}
  },
  async retryEvidence(){
    if(!this.data.canFinish||this.data.busy||this.data.uploading||!this.data.evidenceRetryEnabled||!this.evidenceQueue?.length)return;
    this.setData({uploading:true,uploadError:''});
    try{await this.sendEvidenceQueue();}finally{if(!this.unloaded)this.setData({uploading:false,uploadProgress:''});}
  },
  async sendEvidenceQueue(){
    const total=this.evidenceQueue.length;let done=0;
    try{
      while(this.evidenceQueue.length&&!this.unloaded){
        const item=this.evidenceQueue[0];this.setData({uploadProgress:'正在处理 '+(done+1)+' / '+total+' 张'});
        if(!item.base64)item.base64=await evidence.base64(item.file);
        if(this.unloaded)break;
        this.setData({uploadProgress:'正在上传 '+(done+1)+' / '+total+' 张'});
        await orders.evidenceUpload(this.data.id,item.base64,item.requestId,{retry:this.data.evidenceRetryEnabled,onRetry:()=>{if(!this.unloaded)this.setData({uploadProgress:'网络波动，正在重试当前图片…'});}});
        this.evidenceQueue.shift();done++;if(!this.unloaded)this.setData({pendingEvidence:this.evidenceQueue.length});
      }
    }catch(e){if(!this.unloaded)this.setData({uploadError:(e.message||e.errMsg||'图片上传结果未确认')+'。已保留剩余图片，可在本页重试。'});}
    finally{if(!this.unloaded)await this.refresh();}
  },
  discardEvidence(){
    if(this.data.uploading||this.data.busy)return;
    this.evidenceQueue=[];this.setData({pendingEvidence:0,uploadError:''});
  },
  async removeEvidence(e){
    if(!this.data.canFinish||this.data.busy||this.data.uploading)return;
    this.setData({uploading:true});
    try{await orders.evidenceRemove(this.data.id,e.currentTarget.dataset.id);await this.refresh();}
    catch(err){wx.showToast({title:err.message,icon:'none'});}
    finally{this.setData({uploading:false});}
  },
  previewEvidence(e){const list=e.currentTarget.dataset.group==='draft'?this.data.draftImages:this.data.submittedImages;const urls=list.map(i=>i.url);if(urls.length)wx.previewImage({current:urls[Number(e.currentTarget.dataset.index)||0],urls});},
  reviewCompletion(e){
    if(!this.data.canReviewCompletion||this.data.busy||this.data.imagesLoading||this.data.imageError)return;
    const operation=e.currentTarget.dataset.action,submissionId=this.data.order.completionSubmission?.id;
    if(!['approve_finish','reject_finish'].includes(operation)||!submissionId)return;
    this.setData({busy:true});
    wx.showModal({title:operation==='approve_finish'?'通过完结审核？':'退回补充完结图片？',content:operation==='approve_finish'?'通过后开始 24 小时确认倒计时；老板未确认且未申请售后时自动完成。':'退回后由打手补充图片重新提交。',editable:true,placeholderText:'审核说明或退回原因（5—200 字）',success:async r=>{
      try{if(!r.confirm)return;await orders.change(this.data.id,operation,{submissionId,resolution:r.content});await this.refresh();}
      catch(err){wx.showToast({title:err.message,icon:'none'});}
      finally{this.setData({busy:false});}
    },fail:()=>this.setData({busy:false})});
  },
  reasonInput(e){this.setData({reason:e.detail.value});},
  grab(){this.confirmAction('grab');},
  action(e){this.confirmAction(e.currentTarget.dataset.action);},
  confirmAction(operation){
    if(this.data.busy||this.data.loading||this.data.uploading)return;
    const options={
      grab:['canGrab','抢下这单？','抢单后立即进入服务中，请确认这个时段可以安排。'],
      accept:['canStart','确认开始服务？','请先核对交接内容和预约需求，确认已准备好开工。'],
      finish:['canFinish','提交完结图片审核？','客服审核通过后，老板有 24 小时确认；未确认且未申请售后会自动完成。提交不代表结算。'],
      cancel:['canCancel','申请取消订单？','管理员审核后才能取消，不会自动退款。请填写原因。'],
      complete:['canComplete','确认服务已完成？','请核对服务内容，确认后订单进入已完成。'],
      aftercare:['canAftercare','提交售后申请？','申请将进入管理台处理，不会自动退款。']
    };
    const option=options[operation];if(!option||!this.data[option[0]])return;
    if(operation==='aftercare'&&this.data.reason.trim().length<5){wx.showToast({title:'售后原因至少填写 5 字',icon:'none'});return;}
    if(operation==='finish'&&this.data.imagesLoading)return;
    if(operation==='finish'&&!(this.data.order.completionDraft||[]).length){wx.showToast({title:'请先上传至少 1 张完结图片',icon:'none'});return;}
    if(operation==='finish'&&this.evidenceQueue?.length){wx.showToast({title:'还有待确认图片，请先重试或清除待传队列',icon:'none'});return;}
    this.setData({busy:true});
    wx.showModal({title:option[1],content:option[2],editable:operation==='cancel',placeholderText:operation==='cancel'?'填写取消原因（5—200 字）':'',success:async res=>{
      try{
        if(!res.confirm)return;
        if(operation==='grab')await orders.grab(this.data.id);
        else await orders.change(this.data.id,operation,operation==='finish'?{evidenceIds:(this.data.order.completionDraft||[]).map(f=>f.id),completionNote:this.data.completionNote}:{reason:operation==='cancel'?String(res.content||'').trim():this.data.reason.trim()});
        wx.showToast({title:'操作成功',icon:'success'});await this.refresh();
      }catch(e){wx.showToast({title:e.message,icon:'none'});await this.refresh();}
      finally{this.setData({busy:false});}
    },fail:()=>this.setData({busy:false})});
  },
  openChat(){if(this.data.canChat)wx.navigateTo({url:'/pages/order-chat/index?id='+encodeURIComponent(this.data.id)});},
  workerAvatarError(){this.setData({workerAvatar:''});},
  copyId(){if(this.data.order)wx.setClipboardData({data:this.data.order.displayOrderNo||this.data.order.id});},
  copyGameId(){if(this.data.order?.gameId)wx.setClipboardData({data:this.data.order.gameId});},
});

