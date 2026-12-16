const {cloudEnvId}=require('./config');
App({
  onLaunch(){
    if(cloudEnvId&&cloudEnvId!=='YOUR_CLOUD_ENV_ID'){
      wx.cloud.init({env:cloudEnvId,traceUser:true});
      this.globalData.cloudReady=true;
    }else{
      this.globalData.cloudReady=false;
      console.warn('请在 miniprogram/config.js 配置微信云开发环境 ID');
    }
  },
  globalData:{cloudReady:false}
});
