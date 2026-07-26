const jobsEl=document.querySelector("#jobs"),metricsEl=document.querySelector("#metrics");
const ago=n=>{const s=Math.floor((Date.now()-n)/1000);return s<60?`${s}s ago`:`${Math.floor(s/60)}m ago`};
async function render(){const {jobs,stats}=await fetch("/api/jobs").then(r=>r.json());metricsEl.innerHTML=[
 ["Total jobs",stats.total,"+ live"],["Success rate",`${stats.successRate}%`,"SLO ≥ 99%"],["Active workers",`${stats.active} / 3`,"healthy"],["Avg. latency",`${stats.avgDurationMs}ms`,"p50"]
].map(x=>`<div class="metric"><span>${x[0]}</span><strong>${x[1]}</strong><em>${x[2]}</em></div>`).join("");
jobsEl.innerHTML=jobs.slice(0,10).map(j=>`<tr><td>${j.id.slice(0,8)}</td><td>${j.kind}</td><td><span class="status ${j.state}">${j.state}</span></td><td>${j.attempt}/${j.maxAttempts}</td><td>${j.durationMs?j.durationMs+"ms":"—"}</td><td>${ago(j.createdAt)}</td></tr>`).join("")}
document.querySelector("#bars").innerHTML=Array.from({length:24},(_,i)=>`<i style="height:${25+Math.sin(i*.7)*18+Math.random()*45}%"></i>`).join("");
const dialog=document.querySelector("#dialog");document.querySelector("#new-job").onclick=()=>dialog.showModal();
document.querySelector("#submit").onclick=async e=>{e.preventDefault();await fetch("/api/jobs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:document.querySelector("#kind").value,payload:{fail:document.querySelector("#fail").checked},idempotencyKey:crypto.randomUUID()})});dialog.close();render()};
new EventSource("/api/events").onmessage=render;setInterval(render,3000);render();
