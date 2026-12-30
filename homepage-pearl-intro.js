/* Left half: silent image. Right half: opacity. The real DOM shows through the animated matte. */
(() => {
  "use strict";
  const box=document.getElementById("monse-logo-intro");
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  if(!box||reduce.matches||navigator.connection?.saveData||location.hash||scrollY>20||document.hidden||!("inert" in HTMLElement.prototype))return;
  const key="mm-pearl-live-intro-v1";
  try{if(sessionStorage.getItem(key))return;}catch{}
  const video=box.querySelector("video"),canvas=box.querySelector("canvas"),skip=box.querySelector("button");
  if(!video||!canvas||!skip)return;
  let gl,texture,program,buffer,fitU,outsideU,halfPixelU;
  let done=false,active=false,frame=0,loading,guard,focus,oldOverflow,blocked=[],width=1,height=1;
  function complete(){
    if(done)return;
    done=true;
    clearTimeout(loading);clearTimeout(guard);cancelAnimationFrame(frame);
    const hadFocus=box.contains(document.activeElement);
    box.hidden=true;video.pause();video.removeAttribute("src");video.load();
    removeEventListener("pointerdown",beforeInteraction,true);
    removeEventListener("scroll",beforeScroll);
    removeEventListener("resize",resize);
    removeEventListener("pagehide",complete);
    document.removeEventListener("visibilitychange",visibility);
    document.removeEventListener("keydown",keyDown);
    reduce.removeEventListener?.("change",motion);
    if(gl){gl.deleteTexture(texture);gl.deleteBuffer(buffer);gl.deleteProgram(program);}
    canvas.width=1;canvas.height=1;
    if(!active)return;
    document.body.style.overflow=oldOverflow;
    blocked.forEach(el=>el.inert=false);
    if(focus?.isConnected&&focus!==document.body)focus.focus({preventScroll:true});
    else if(hadFocus){
      const hero=document.querySelector("main .hero h1");
      if(hero){hero.setAttribute("tabindex","-1");hero.focus({preventScroll:true});}
    }
  }
  const visibility=()=>{if(document.hidden)complete();};
  const motion=()=>{if(reduce.matches)complete();};
  const beforeInteraction=()=>{if(!active)complete();};
  const beforeScroll=()=>{if(!active&&scrollY>20)complete();};
  function keyDown(e){
    if(!active){complete();return;}
    if(e.key==="Escape"){e.preventDefault();complete();}
    if(e.key==="Tab"){e.preventDefault();skip.focus({preventScroll:true});}
  }
  const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  function shader(type,source){
    const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){gl.deleteShader(sh);throw new Error("Shader unavailable");}
    return sh;
  }
  function setUp(){
    gl=canvas.getContext("webgl",{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,stencil:false,powerPreference:"low-power"});
    if(!gl)throw new Error("Renderer not available");
    const vertex=shader(gl.VERTEX_SHADER,`attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`);
    const fragment=shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      uniform sampler2D film; uniform vec2 fit;
      uniform float outsideOpacity; uniform float halfPixel;
      varying vec2 uv;
      void main(){
        vec2 at=(uv-vec2(.5))/fit+vec2(.5);
        if(at.x<0.||at.y<0.||at.x>1.||at.y>1.){
          gl_FragColor=vec4(0.,0.,0.,outsideOpacity); return;
        }
        float px=clamp(at.x*.5,halfPixel,.5-halfPixel);
        vec3 color=texture2D(film,vec2(px,at.y)).rgb;
        float a=texture2D(film,vec2(.5+px,at.y)).g;
        gl_FragColor=vec4(color,smoothstep(.026,.974,a));
      }`);
    program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
    gl.deleteShader(vertex);gl.deleteShader(fragment);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error("Renderer not available");
    gl.useProgram(program);
    buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const p=gl.getAttribLocation(program,"p");gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
    texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.uniform1i(gl.getUniformLocation(program,"film"),0);
    fitU=gl.getUniformLocation(program,"fit");outsideU=gl.getUniformLocation(program,"outsideOpacity");halfPixelU=gl.getUniformLocation(program,"halfPixel");
    canvas.addEventListener("webglcontextlost",complete,{once:true});
  }
  function resize(){
    const r=box.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);
    const scale=Math.min(devicePixelRatio||1,1.55,1440/Math.max(width,height));
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    gl.viewport(0,0,canvas.width,canvas.height);
  }
  function draw(){
    if(done)return;
    const time=video.currentTime;
    if(time>=7.37||video.ended){complete();return;}
    try{
      const ar=(video.videoWidth*.5)/video.videoHeight;
      if(!ar||video.readyState<2)throw new Error("No frame");
      const crop=1+ease((time-5.64)/1.44)*(width<height?Math.min(1.05,height/width-1):0);
      gl.uniform2f(fitU,Math.min(1,ar*height/width)*crop,Math.min(1,width/(height*ar))*crop);
      gl.uniform1f(halfPixelU,.5/video.videoWidth);
      gl.uniform1f(outsideU,1-ease((time-6.62)/.65));
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      frame=requestAnimationFrame(draw);
    }catch{complete();}
  }
  function launch(){
    if(active||done)return;
    if(reduce.matches||document.hidden||scrollY>20){complete();return;}
    clearTimeout(loading);
    try{setUp();}catch{complete();return;}
    focus=document.activeElement;oldOverflow=document.body.style.overflow;
    blocked=[...document.body.children].filter(n=>n!==box&&!n.inert&&!["SCRIPT","STYLE","LINK"].includes(n.tagName));
    active=true;
    try{
      box.hidden=false;resize();draw();
      if(done)return;
      blocked.forEach(n=>n.inert=true);document.body.style.overflow="hidden";
      skip.focus({preventScroll:true});
      try{sessionStorage.setItem(key,"1");}catch{}
      addEventListener("resize",resize,{passive:true});
      guard=setTimeout(complete,7950);
    }catch{complete();}
  }
  skip.addEventListener("click",complete);
  video.addEventListener("playing",launch,{once:true});
  video.addEventListener("ended",complete,{once:true});
  video.addEventListener("error",complete,{once:true});
  video.addEventListener("stalled",()=>{if(active)complete();});
  addEventListener("pointerdown",beforeInteraction,true);
  addEventListener("scroll",beforeScroll,{passive:true});
  addEventListener("pagehide",complete,{once:true});
  document.addEventListener("visibilitychange",visibility);
  document.addEventListener("keydown",keyDown);
  reduce.addEventListener?.("change",motion);
  loading=setTimeout(complete,1050);
  video.muted=true;
  video.src="images/monse-pearl-aperture.mp4?v=1";
  video.play()?.catch(complete);
})();
