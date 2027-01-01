const express = require("express");
const crypto = require("crypto");
const path = require("path");
const app = express();
app.use(express.urlencoded({extended:true}));
app.use(express.json());

const PAYNOW_ID = "29231";
const PAYNOW_KEY = process.env.PAYNOW_KEY;
const BASE_URL = process.env.BASE_URL;

let users = {}, orders = {};

function hash(values){
  return crypto.createHash("sha512").update(values.join("") + PAYNOW_KEY).digest("hex").toUpperCase();
}
function parsePaynow(text){
  let obj={};
  text.split("&").forEach(p=>{
    let i=p.indexOf("=");
    obj[decodeURIComponent(p.slice(0,i)).toLowerCase()] =
      decodeURIComponent((p.slice(i+1)||"").replace(/\+/g," "));
  });
  return obj;
}
function credit(ref){
  const o=orders[ref];
  if(!o || o.paid) return;
  o.paid=true;
  users[o.user]=(users[o.user]||0)+o.coins;
}

app.get("/buy", async (req,res)=>{
  const {user,amount,coins,email} = req.query;
  const reference = "TLC" + Date.now();
  orders[reference] = {user,coins:+coins,paid:false};
  const fields = {
    id:PAYNOW_ID, reference, amount:(+amount).toFixed(2),
    additionalinfo:"TLC Gold Ludo "+coins+" coins",
    returnurl:BASE_URL+"/success?ref="+reference,
    resulturl:BASE_URL+"/paynow/result",
    authemail:email||"", status:"Message"
  };
  fields.hash = hash(Object.values(fields));
  const r = await fetch("https://www.paynow.co.zw/interface/initiatetransaction",{
    method:"POST",
    headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams(fields)
  });
  const data = parsePaynow(await r.text());
  console.log("Paynow:",data);
  if(data.status && data.status.toLowerCase()==="ok"){
    orders[reference].pollurl = data.pollurl;
    return res.redirect(data.browserurl);
  }
  res.send("Paynow error: "+JSON.stringify(data));
});

app.post("/paynow/result",(req,res)=>{
  if(req.body.status && req.body.status.toLowerCase()==="paid") credit(req.body.reference);
  res.send("OK");
});

app.get("/success", async (req,res)=>{
  const o=orders[req.query.ref];
  if(o && o.pollurl){
    const data=parsePaynow(await (await fetch(o.pollurl)).text());
    if(data.status && data.status.toLowerCase()==="paid") credit(req.query.ref);
  }
  res.redirect("/");
});

app.get("/balance",(req,res)=>res.json({coins:users[req.query.user]||0}));
app.get("/",(req,res)=>res.sendFile(path.join(__dirname,"index.html")));
app.listen(process.env.PORT||3000,()=>console.log("TLC running"));
