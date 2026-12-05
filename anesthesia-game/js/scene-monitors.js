/* 把动态显示内容投影到术中画面里的实体设备屏幕。 */
(() => {
  const width=240, height=148;
  const accent=['#5ed7c8','#e7c566','#ffaf53','#ff6572'];

  // CSS 齐次坐标变换。四个角依次为左上、右上、右下、左下。
  function screenTransform([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]) {
    const dx1=x1-x2, dx2=x3-x2, dx3=x0-x1+x2-x3;
    const dy1=y1-y2, dy2=y3-y2, dy3=y0-y1+y2-y3;
    const det=dx1*dy2-dx2*dy1;
    if(!det) return '';
    const g=(dx3*dy2-dx2*dy3)/det, h=(dx1*dy3-dx3*dy1)/det;
    return 'matrix3d('+[
      (x1-x0+g*x1)/width,(y1-y0+g*y1)/width,0,g/width,
      (x3-x0+h*x3)/height,(y3-y0+h*y3)/height,0,h/height,
      0,0,1,0,x0,y0,0,1,
    ].join(',')+')';
  }

  function drawTrace(ctx,row,values,color,amplitude) {
    const base=51+row*27;
    ctx.strokeStyle='rgba(115,174,163,.24)';
    ctx.beginPath();
    ctx.moveTo(10,base+5); ctx.lineTo(167,base+5); ctx.stroke();
    if(!values?.length) return;
    ctx.strokeStyle=color;
    ctx.lineWidth=1.5;
    ctx.shadowColor=color;
    ctx.shadowBlur=3;
    ctx.beginPath();
    const count=Math.min(230,values.length), start=values.length-count;
    for(let i=0;i<count;i++){
      const x=10+157*i/Math.max(count-1,1);
      const y=base-values[start+i]*amplitude;
      if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke();
    ctx.shadowBlur=0;
    ctx.lineWidth=1;
    ctx.fillStyle=color;
    // 只画失焦的读数轮廓，准确的数值由前置面板呈现。
    ctx.globalAlpha=.65;
    ctx.filter='blur(1.2px)';
    for(let i=0;i<3;i++) ctx.fillRect(184+i*12,base-15,7,10);
    ctx.filter='none';
    ctx.globalAlpha=1;
  }

  function paint(ctx,kind,state) {
    const {severity,pulse,waves}=state;
    const color=accent[severity];
    const glass=ctx.createLinearGradient(0,0,0,height);
    glass.addColorStop(0,severity===3?'#2b171d':'#153541');
    glass.addColorStop(1,'#071b21');
    ctx.fillStyle=glass;
    ctx.fillRect(0,0,width,height);
    ctx.fillStyle=color;
    ctx.globalAlpha=severity ? .53+pulse*.35 : .28;
    ctx.fillRect(0,0,width,21);
    ctx.globalAlpha=1;
    ctx.fillRect(10,8,7,6);
    ctx.font='bold 12px sans-serif';
    ctx.fillStyle='#f0fbf8';
    ctx.fillText(severity===3?'ALARM':severity?'CHECK':kind==='patient'?'MONITOR':'SYSTEM',26,15);
    ctx.fillStyle='rgba(139,212,205,.14)';
    for(let x=19;x<173;x+=17) ctx.fillRect(x,25,1,111);
    ctx.fillRect(174,25,1,111);
    const channels=kind==='patient'
      ? [
        [waves.ecg,severity===3?'#ff8387':'#59e691',18],
        [waves.pleth,'#63ddef',19],
        [waves.abp||waves.co2,waves.abp?'#f37c7f':'#f2cf71',17],
      ]
      : [
        [waves.co2,'#f2cf71',19],
        [waves.paw||waves.pleth,'#65d7de',16],
        [waves.ecg,'#69e6a6',12],
      ];
    channels.forEach(([values,trace,amplitude],row)=>drawTrace(ctx,row,values,trace,amplitude));
    ctx.fillStyle=severity?color:'#59ad9e';
    ctx.globalAlpha=severity ? .5+pulse*.5 : .45;
    ctx.fillRect(0,height-4,width,4);
    ctx.globalAlpha=1;
  }

  window.createSceneMonitors = function (plate, layouts) {
    const layer=plate.querySelector('.scene-monitors');
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    let layout, sourceVideo=null, surfaces=[], lastDraw=-Infinity;

    function resize() {
      if(!layout||!plate.clientWidth||!plate.clientHeight) return;
      const [photoWidth,photoHeight]=sourceVideo?[sourceVideo.videoWidth,sourceVideo.videoHeight]:layouts.size;
      // 跟随背景的 cover 裁切位置和共同父层上的镜头晃动。
      const scale=Math.max(plate.clientWidth/photoWidth,plate.clientHeight/photoHeight);
      const position=parseFloat(sourceVideo?getComputedStyle(sourceVideo).objectPosition:getComputedStyle(plate).backgroundPositionX);
      const left=(plate.clientWidth-photoWidth*scale)*(Number.isFinite(position)?position/100:.5);
      const top=(plate.clientHeight-photoHeight*scale)/2;
      for(const {canvas,corners} of surfaces){
        canvas.style.transform=screenTransform(corners.map(([x,y])=>[left+x*scale,top+y*scale]));
      }
    }

    function setSource(path, video=null) {
      const name=path?.split('/').pop();
      const next=video?layouts?.videos?.[name]:layouts?.photos?.[name];
      const nextVideo=next?video:null;
      if(next===layout&&nextVideo===sourceVideo) return !!layout;
      layout=next;
      sourceVideo=nextVideo;
      plate.toggleAttribute('data-monitor-scene',!!layout);
      layer.replaceChildren();
      layer.hidden=true;
      delete layer.dataset.alarm;
      surfaces=(layout||[]).map((corners,i)=>{
        const canvas=document.createElement('canvas');
        canvas.width=width;
        canvas.height=height;
        layer.append(canvas);
        return {canvas,ctx:canvas.getContext('2d'),corners,kind:i===0?'patient':'system'};
      });
      lastDraw=-Infinity;
      resize();
      return !!layout;
    }

    function draw(now,{powered,severity,waves}) {
      if(!powered||!surfaces.length){
        layer.hidden=true;
        delete layer.dataset.alarm;
        return;
      }
      if(now-lastDraw<42&&layer.dataset.alarm===String(severity)) return;
      lastDraw=now;
      const pulse=motion.matches ? 0 : (1+Math.sin(now/310))/2;
      for(const {ctx,kind} of surfaces) paint(ctx,kind,{severity,pulse,waves});
      layer.dataset.alarm=String(severity);
      layer.hidden=false;
    }

    return {setSource,resize,draw};
  };
})();
