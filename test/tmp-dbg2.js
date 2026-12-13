const puppeteer = require('puppeteer-core');
const BASE='https://saboora.onrender.com';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const code = await fetch(BASE+'/api/rooms',{method:'POST'}).then(r=>r.json()).then(d=>d.code);
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox'],defaultViewport:{width:390,height:844,isMobile:true,hasTouch:true}});
  const s = await b.newPage();
  const errs=[]; s.on('pageerror',e=>errs.push(e.message));
  await s.goto(BASE+'/student.html?code='+code+'&name='+encodeURIComponent('سلمى'),{waitUntil:'networkidle2'});
  await sleep(1500);
  const info = await s.evaluate(()=>({
    url: location.href,
    badge: !!document.getElementById('quizBadge'),
    tabs: [...document.querySelectorAll('.tab')].map(t=>t.id||t.dataset.panel),
    bodyStart: document.body.innerText.slice(0,120)
  }));
  console.log(JSON.stringify({info,errs},null,1));
  await b.close();
})();
