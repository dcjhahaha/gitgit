// Images are sent through the authorized cloud function; clients never choose a cloud file ID.
const maxBytes=1024*1024;
function choose(count){
 return new Promise((resolve,reject)=>wx.chooseMedia({count,mediaType:['image'],sourceType:['album','camera'],sizeType:['compressed'],success:r=>resolve(r.tempFiles),fail:reject}));
}
async function prepare(file,{avatar=false}={}){
 const fs=wx.getFileSystemManager(),original=file.tempFilePath;
 const info=path=>new Promise((resolve,reject)=>fs.getFileInfo({filePath:path,success:resolve,fail:reject}));
 let best={path:original,...await info(original)};
 const originalSize=best.size,limit=avatar?256*1024:maxBytes,target=avatar?120*1024:600*1024;
 let dimensions=null;
 try{dimensions=await new Promise((resolve,reject)=>wx.getImageInfo({src:original,success:resolve,fail:reject}));}catch(e){}
 // Keep evidence readable; prefer 1920px and only downsize further when still large.
 const edges=avatar?[512,384,320]:[1920,1600,1440],qualities=[82,68,55];
 for(let i=0;i<edges.length;i++){
   const long=dimensions?Math.max(dimensions.width,dimensions.height):0;
   if(best.size<=target&&(!avatar||!long||long<=edges[0]))break;
   const scale=long?Math.min(1,edges[i]/long):1;
   const size=dimensions?{compressedWidth:Math.max(1,Math.round(dimensions.width*scale)),compressedHeight:Math.max(1,Math.round(dimensions.height*scale))}:{};
   try{const result=await new Promise((resolve,reject)=>wx.compressImage({src:original,quality:qualities[i],...size,success:resolve,fail:reject}));const candidate={path:result.tempFilePath,...await info(result.tempFilePath)};if(candidate.size<best.size)best=candidate;}catch(e){}
   if(best.size<=target)break;
 }
 if(best.size>limit)throw Error(avatar?'头像压缩后仍超过 256 KB，请裁剪后重试':'图片压缩后仍超过 1 MB，请裁剪关键画面后重试');
 const base64=await new Promise((resolve,reject)=>fs.readFile({filePath:best.path,encoding:'base64',success:r=>resolve(r.data),fail:reject}));
 return {base64,tempFilePath:best.path,size:best.size,originalSize};
}
async function base64(file,options){return (await prepare(file,options)).base64;}
module.exports={choose,base64,prepare};

