#!/bin/bash
set -euo pipefail
name=stories-pg-test-$(openssl rand -hex 6)
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
docker network create --internal "$name" >/dev/null
trap 'docker rm -fv "$name" >/dev/null; docker network rm "$name" >/dev/null' EXIT
docker run -d --name "$name" --network "$name" --network-alias postgres -e POSTGRES_PASSWORD postgres:18.7-alpine >/dev/null
for i in {1..30}; do docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break; sleep 1; done
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres <schema.sql
docker run --rm -i -e POSTGRES_PASSWORD -e PGHOST=postgres -e PGDATABASE=postgres -e PGUSER=postgres -e PGPASSWORD_FILE=/tmp/pass --network "$name" stories:local sh -ec 'umask 077; printf %s "$POSTGRES_PASSWORD" >/tmp/pass; node --input-type=module -' <<'JS'
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {postgresDatabase} from "./database.js";
import {app} from "./server.js";
const id=crypto.randomUUID();
let offline=true;
const model=createServer((req,res)=>offline?res.writeHead(503).end():res.end(JSON.stringify({choices:[{message:{content:"Blumen"}}]})));
await new Promise(r=>model.listen(0,"127.0.0.1",r));
let html,feedbackCalls=0,piOffline=false;
async function start(){
 const db=await postgresDatabase(process.env);
 const server=app(db,{target:"local",pi:true,async transfer(payload){
   if(payload.operation==="feedback_batch"){
    feedbackCalls++;
    if(piOffline)throw Error("offline");
    return {[id]:{up:3,down:1,views:[{hour:3600000,count:5,extra:"private"}]}};
   }
   html=payload.html;
 }}, {},{AI_URL:"http://127.0.0.1:"+model.address().port,AI_PROVIDER:"llama",AI_MODEL:"test"});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 return server;
}
let server=await start();
function call(path,data){
 const origin="http://127.0.0.1:"+server.address().port;
 return fetch(origin+path,data?{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(data)}:{});
}
async function request(path,data){
 const r=await call(path,data);assert.equal(r.status,200,path);return r.json();
}
const versions={en:{title:"Flowers",body:"Field",comments:[{start:0,quote:"Field",text:"private"}]},de:{title:"",body:""}};
const draft={id,rev:0,versions};
assert.deepEqual((await Promise.all([call("/api",draft),call("/api",draft)])).map(r=>r.status).sort(),[200,409]);
assert.equal(await request("/api",{...draft,rev:1}),2);
await request("/edition",{id,rev:2,selected:["en"]});
const current=async()=> (await request("/editions"))[0];
await request("/publish",await current());
async function waitFor(test){
 for(let i=0;i<200;i++){
  if(test((await current()).translation))return;
  await new Promise(r=>setTimeout(r,50));
 }
 assert.fail("Translation state timed out");
}
await waitFor(job=>job?.state==="pending" && job.due>Date.now());
offline=false;
await request("/retry",await current());
await waitFor(job=>job?.state==="ready");
assert.match(html, /<article class="reading" id="en"/);
assert.ok(html.indexOf('id="en"')<html.indexOf('id="de"'));
assert.match(html,/Blumen/);assert.doesNotMatch(html,/private/);
const cached=await request("/feedback/"+id);
assert.deepEqual(cached.views,[{hour:3600000,count:5}]);
assert.equal(cached.up,3);
assert.equal(feedbackCalls,1);
piOffline=true;
await new Promise(r=>server.close(r));
server=await start();
assert.equal((await request("/api/"+id)).length,2);
assert.deepEqual(await request("/feedback/"+id),cached);
assert.equal(feedbackCalls,2);
assert.equal((await request("/api"))[0].versions.en.comments[0].text,"private");
assert.equal((await current()).translation.state,"ready");
assert.equal(typeof (await current()).saved,"number");
await request("/unpublish",await current());
await request("/withdraw",{id,rev:2});
assert.deepEqual(await request("/editions"),[]);
server.close(); model.close();
console.log("PostgreSQL restart, conflict, private history, publication, translation and withdrawal passed");
JS
