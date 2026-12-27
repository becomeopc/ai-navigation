import {
  LOCALE_COOKIE,
  LOCALE_STORAGE_KEY,
  THEME_COLORS,
  THEME_EVENT,
  THEME_STORAGE_KEY,
} from "./theme";

/**
 * Single pre-paint inline script that prevents theme/locale FOUC and tracks
 * `data-scrolled` on `<html>` without React scroll state.
 */
export const PAINT_STATE_SCRIPT = `(function(){
  var root=document.documentElement;
  function syncScroll(){
    var y=window.scrollY||root.scrollTop||0;
    var next=y>8?"true":"false";
    if(root.getAttribute("data-scrolled")!==next)root.setAttribute("data-scrolled",next);
  }
  syncScroll();
  if(!window.__ainavScroll){
    window.__ainavScroll=true;
    window.addEventListener("scroll",syncScroll,{passive:true});
    window.addEventListener("pageshow",syncScroll);
  }

  var tKey=${JSON.stringify(THEME_STORAGE_KEY)};
  var tEvent=${JSON.stringify(THEME_EVENT)};
  var tColors=${JSON.stringify(THEME_COLORS)};
  var mq=window.matchMedia("(prefers-color-scheme: dark)");
  function readPref(){
    try{var v=localStorage.getItem(tKey);return v==="light"||v==="dark"||v==="system"?v:"system"}catch(e){return "system"}
  }
  function setMeta(theme){
    var head=document.head;
    if(!head)return;
    var m=head.querySelector('meta[name="theme-color"]');
    if(!m){m=document.createElement("meta");m.setAttribute("name","theme-color");head.appendChild(m);}
    m.setAttribute("content",tColors[theme]);
  }
  function applyTheme(pref,notify){
    var resolved=pref==="system"?(mq.matches?"dark":"light"):pref;
    root.setAttribute("data-theme",resolved);
    root.setAttribute("data-theme-preference",pref);
    root.style.colorScheme=resolved;
    setMeta(resolved);
    if(notify)window.dispatchEvent(new Event(tEvent));
  }
  applyTheme(readPref(),false);
  if(!window.__ainavTheme){
    window.__ainavTheme=true;
    mq.addEventListener("change",function(){
      if(root.getAttribute("data-theme-preference")==="system")applyTheme("system",true);
    });
    window.addEventListener("storage",function(e){
      if(e.key===tKey||e.key===null)applyTheme(readPref(),true);
    });
  }

  try{
    var lKey=${JSON.stringify(LOCALE_STORAGE_KEY)};
    var lCookie=${JSON.stringify(LOCALE_COOKIE)};
    var stored=localStorage.getItem(lKey);
    var m=document.cookie.match(new RegExp("(?:^|; )"+lCookie+"=(zh|en)"));
    var lang=(stored==="zh"||stored==="en")?stored:(m?m[1]:((navigator.language||"").toLowerCase().startsWith("zh")?"zh":"en"));
    root.setAttribute("data-locale",lang);
    root.setAttribute("lang",lang==="zh"?"zh-Hans":"en");
  }catch(e){}
})();`;
