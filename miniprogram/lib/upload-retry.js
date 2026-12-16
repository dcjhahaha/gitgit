// Use only with operations that the server deduplicates by request ID.
function transient(error){return /timeout|timed out|超时|network|网络|socket|ECONN|connection|连接失败/i.test(error?.errMsg||error?.message||'');}
async function onceMore(operation,onRetry){
 try{return await operation();}catch(error){
   if(!transient(error))throw error;
   if(onRetry)onRetry();
   await new Promise(resolve=>setTimeout(resolve,400));
   return operation();
 }
}
module.exports={onceMore,transient};
