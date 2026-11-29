import { getDatabase } from '@netlify/database';
import { hash, compare } from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomInt, randomUUID, createHash, timingSafeEqual } from 'node:crypto';

const db = () => getDatabase();
const secret = () => process.env.JWT_SECRET;
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
const fail = (message,status=400) => json({error:message},status);
const cookie = (token) => `nixo_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`;
const adminCookie = token => `nixo_admin=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`;
function isAdmin(req){try{const raw=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('nixo_admin='))?.slice(11);return jwt.verify(raw||'',secret()).role==='admin';}catch{return false}}
const needAdmin=req=>isAdmin(req)?null:fail('Admin login প্রয়োজন।',401);
function getToken(req){ return (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('nixo_session='))?.slice(13); }
async function user(req){ try { const p=jwt.verify(getToken(req)||'',secret()); const rows=await db().sql`SELECT id,name,email,phone FROM customers WHERE id=${p.id}`; return rows[0]||null; } catch{return null;} }
const body = async req => { try{return await req.json()}catch{return {}} };
const sha = s => createHash('sha256').update(s).digest('hex');
async function sendSms(phone,code){
 const {TWILIO_ACCOUNT_SID:sid,TWILIO_AUTH_TOKEN:token,TWILIO_FROM_NUMBER:from}=process.env;
 if(!sid||!token||!from) throw new Error('SMS gateway not configured. Add Twilio credentials first.');
 const form=new URLSearchParams({To:phone,From:from,Body:`Your NIXO verification code is ${code}. It expires in 5 minutes.`});
 const r=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(`${sid}:${token}`).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:form});
 if(!r.ok) throw new Error('SMS provider rejected the request.');
}
async function createSslSession(order,customer,base){
 const {SSLCOMMERZ_STORE_ID:id,SSLCOMMERZ_STORE_PASSWORD:pass,SSLCOMMERZ_SANDBOX:sandbox}=process.env;
 if(!id||!pass) throw new Error('SSLCOMMERZ merchant credentials are missing.');
 const root=sandbox==='false'?'https://securepay.sslcommerz.com':'https://sandbox.sslcommerz.com';
 const params=new URLSearchParams({store_id:id,store_passwd:pass,total_amount:String(order.total),currency:'BDT',tran_id:`NIXO-${order.id}-${randomUUID().slice(0,8)}`,product_category:'clothing',product_name:'NIXO Order',product_profile:'physical-goods',cus_name:customer.name,cus_email:customer.email||'customer@nixo.store',cus_add1:order.address,cus_city:'Bangladesh',cus_country:'Bangladesh',cus_phone:order.phone,shipping_method:'YES',ship_name:customer.name,ship_add1:order.address,ship_city:'Bangladesh',ship_country:'Bangladesh',success_url:`${base}/api/payment/ssl/success`,fail_url:`${base}/api/payment/ssl/fail`,cancel_url:`${base}/api/payment/ssl/cancel`,ipn_url:`${base}/api/payment/ssl/ipn`,value_a:String(order.id)});
 const r=await fetch(`${root}/gwprocess/v4/api.php`,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:params}); const data=await r.json();
 if(!r.ok||!data.GatewayPageURL) throw new Error(data.failedreason||'Could not create SSLCOMMERZ session.');
 await db().sql`UPDATE orders SET provider_ref=${data.sessionkey||data.tran_id} WHERE id=${order.id}`;
 return data.GatewayPageURL;
}
async function createBkash(order,customer,base){
 const {BKASH_BASE_URL,BKASH_APP_KEY,BKASH_APP_SECRET,BKASH_USERNAME,BKASH_PASSWORD}=process.env;
 if(!BKASH_BASE_URL||!BKASH_APP_KEY||!BKASH_APP_SECRET||!BKASH_USERNAME||!BKASH_PASSWORD) throw new Error('bKash merchant API credentials are missing.');
 const root=BKASH_BASE_URL.replace(/\/$/,'');
 const tokenRes=await fetch(`${root}/tokenized/checkout/token/grant`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',username:BKASH_USERNAME,password:BKASH_PASSWORD,'X-App-Key':BKASH_APP_KEY},body:JSON.stringify({app_key:BKASH_APP_KEY,app_secret:BKASH_APP_SECRET})});
 const token=await tokenRes.json(); if(!token.id_token) throw new Error(token.statusMessage||'bKash token request failed.');
 const create=await fetch(`${root}/tokenized/checkout/create`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:token.id_token,'X-App-Key':BKASH_APP_KEY},body:JSON.stringify({mode:'0011',payerReference:customer.phone||String(customer.id),callbackURL:`${base}/api/payment/bkash/callback?order=${order.id}`,amount:Number(order.total).toFixed(2),currency:'BDT',intent:'sale',merchantInvoiceNumber:`NIXO-${order.id}`})});
 const data=await create.json(); if(!data.bkashURL||!data.paymentID) throw new Error(data.statusMessage||'bKash payment creation failed.');
 await db().sql`UPDATE orders SET provider_ref=${data.paymentID} WHERE id=${order.id}`; return data.bkashURL;
}
async function route(req,context){
 const path=new URL(req.url).pathname.replace(/^\/api\/?/,''); const method=req.method;
 if(method==='OPTIONS') return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':process.env.URL||'*','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'}});
 if(path==='auth/signup'&&method==='POST'){
  const b=await body(req); if(!b.name||!b.email||!b.password||b.password.length<8) return fail('নাম, ইমেইল এবং কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।');
  try{const h=await hash(b.password,12); const rows=await db().sql`INSERT INTO customers(name,email,password_hash) VALUES(${b.name},${b.email.toLowerCase()},${h}) RETURNING id,name,email,phone`; const u=rows[0]; const t=jwt.sign({id:u.id},secret(),{expiresIn:'7d'}); return json({user:u},201,{'Set-Cookie':cookie(t)});}catch(e){return fail('এই ইমেইলটি আগে ব্যবহার করা হয়েছে অথবা সার্ভার সেটআপ অসম্পূর্ণ।',409)}
 }
 if(path==='auth/login'&&method==='POST'){
  const b=await body(req); const rows=await db().sql`SELECT * FROM customers WHERE email=${String(b.email||'').toLowerCase()}`; if(!rows[0]||!rows[0].password_hash||!(await compare(b.password||'',rows[0].password_hash))) return fail('ইমেইল বা পাসওয়ার্ড সঠিক নয়।',401);
  const u=rows[0],t=jwt.sign({id:u.id},secret(),{expiresIn:'7d'}); return json({user:{id:u.id,name:u.name,email:u.email,phone:u.phone}},200,{'Set-Cookie':cookie(t)});
 }
 if(path==='auth/otp/request'&&method==='POST'){
  const b=await body(req),phone=String(b.phone||''); if(!/^\+?8801[3-9]\d{8}$/.test(phone)) return fail('বাংলাদেশের সঠিক মোবাইল নম্বর দিন (+8801XXXXXXXXX)।');
  const code=String(randomInt(100000,999999)); await db().sql`INSERT INTO otp_codes(phone,code_hash,expires_at) VALUES(${phone},${sha(code)},NOW()+INTERVAL '5 minutes')`;
  try{await sendSms(phone,code);return json({message:'OTP পাঠানো হয়েছে।'});}catch(e){return fail(e.message,503)}
 }
 if(path==='auth/otp/verify'&&method==='POST'){
  const b=await body(req),phone=String(b.phone||''),code=String(b.code||''); const rows=await db().sql`SELECT * FROM otp_codes WHERE phone=${phone} AND code_hash=${sha(code)} AND used_at IS NULL AND expires_at>NOW() ORDER BY id DESC LIMIT 1`;
  if(!rows[0]) return fail('OTP ভুল অথবা মেয়াদ শেষ।',401); await db().sql`UPDATE otp_codes SET used_at=NOW() WHERE id=${rows[0].id}`;
  let users=await db().sql`SELECT id,name,email,phone FROM customers WHERE phone=${phone}`; let u=users[0]; if(!u){const n=await db().sql`INSERT INTO customers(name,phone) VALUES(${'NIXO Customer'},${phone}) RETURNING id,name,email,phone`;u=n[0];}
  const t=jwt.sign({id:u.id},secret(),{expiresIn:'7d'});return json({user:u},200,{'Set-Cookie':cookie(t)});
 }
 if(path==='auth/me'&&method==='GET'){const u=await user(req);return u?json({user:u}):fail('লগইন করুন।',401)}
 if(path==='auth/logout'&&method==='POST') return json({ok:true},200,{'Set-Cookie':'nixo_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});
 if(path==='admin/login'&&method==='POST'){const b=await body(req),given=String(b.password||''),expected=String(process.env.ADMIN_PASSWORD||'');if(!expected)return fail('ADMIN_PASSWORD সেট করা হয়নি।',503);const a=Buffer.from(given),z=Buffer.from(expected);if(a.length!==z.length||!timingSafeEqual(a,z))return fail('Admin password সঠিক নয়।',401);const token=jwt.sign({role:'admin'},secret(),{expiresIn:'8h'});return json({ok:true},200,{'Set-Cookie':adminCookie(token)});}
 if(path==='admin/logout'&&method==='POST')return json({ok:true},200,{'Set-Cookie':'nixo_admin=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'});
 if(path==='admin/orders'&&method==='GET'){const denied=needAdmin(req);if(denied)return denied;const rows=await db().sql`SELECT o.*,c.name AS customer_name,c.email AS customer_email FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.id DESC LIMIT 200`;return json(rows);}
 if(path==='admin/reviews'&&method==='GET'){const denied=needAdmin(req);if(denied)return denied;const rows=await db().sql`SELECT r.*,c.name AS customer_name,p.name AS product_name FROM product_reviews r JOIN customers c ON c.id=r.customer_id JOIN products p ON p.id=r.product_id ORDER BY r.created_at DESC LIMIT 200`;return json(rows);}
 if(path==='admin/review/update'&&method==='POST'){const denied=needAdmin(req);if(denied)return denied;const b=await body(req);await db().sql`UPDATE product_reviews SET approved=${!!b.approved} WHERE id=${Number(b.reviewId)}`;return json({ok:true});}
 if(path==='admin/evidence'&&method==='POST'){const denied=needAdmin(req);if(denied)return denied;const b=await body(req);if(!b.title||!b.proofUrl)return fail('শিরোনাম ও Facebook/Messenger proof link দিন।');const rows=await db().sql`INSERT INTO social_proofs(title,platform,proof_url,image_url,caption) VALUES(${String(b.title)},${String(b.platform||'Facebook')},${String(b.proofUrl)},${String(b.imageUrl||'')},${String(b.caption||'')}) RETURNING *`;return json(rows[0],201);}
 if(path==='admin/evidence/delete'&&method==='POST'){const denied=needAdmin(req);if(denied)return denied;const b=await body(req);await db().sql`UPDATE social_proofs SET active=false WHERE id=${Number(b.id)}`;return json({ok:true});}
 if(path==='social-proof'&&method==='GET'){const rows=await db().sql`SELECT id,title,platform,proof_url,image_url,caption FROM social_proofs WHERE active=true ORDER BY id DESC`;return json(rows);}
 if(path==='reviews'&&method==='GET'){const productId=Number(new URL(req.url).searchParams.get('productId'));const rows=await db().sql`SELECT r.id,r.rating,r.review_text,r.created_at,c.name AS customer_name,p.name AS product_name FROM product_reviews r JOIN customers c ON c.id=r.customer_id JOIN products p ON p.id=r.product_id WHERE r.approved=true AND (${productId||0}=0 OR r.product_id=${productId||0}) ORDER BY r.created_at DESC LIMIT 100`;return json(rows);}
 if(path==='reviews'&&method==='POST'){const u=await user(req);if(!u)return fail('রিভিউ দিতে লগইন করুন।',401);const b=await body(req),productId=Number(b.productId),orderId=Number(b.orderId),rating=Number(b.rating);if(!productId||!orderId||rating<1||rating>5||!String(b.reviewText||'').trim())return fail('পণ্য, ডেলিভার্ড অর্ডার, ১-৫ রেটিং ও রিভিউ লিখুন।');const eligible=await db().sql`SELECT oi.id FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.id=${orderId} AND o.customer_id=${u.id} AND o.status='delivered' AND oi.product_id=${productId} LIMIT 1`;if(!eligible[0])return fail('শুধু আপনার Delivered অর্ডারের পণ্যে রিভিউ দিতে পারবেন।',403);try{const rows=await db().sql`INSERT INTO product_reviews(customer_id,product_id,order_id,rating,review_text) VALUES(${u.id},${productId},${orderId},${rating},${String(b.reviewText).slice(0,1500)}) RETURNING id`;return json({ok:true,id:rows[0].id,message:'রিভিউ জমা হয়েছে; Admin অনুমোদনের পর প্রকাশিত হবে।'},201)}catch{return fail('এই অর্ডারের পণ্যে আপনি ইতিমধ্যে রিভিউ দিয়েছেন।',409)}}
 if(path==='admin/order/update'&&method==='POST'){const denied=needAdmin(req);if(denied)return denied;const b=await body(req),id=Number(b.orderId);if(!Number.isInteger(id)||id<1)return fail('Order ID সঠিক নয়।');if(b.approveAdvance){await db().sql`UPDATE orders SET payment_status='advance_paid',status='confirmed',updated_at=NOW() WHERE id=${id} AND payment_status='pending_verification'`;return json({ok:true,message:'অগ্রিম পেমেন্ট অনুমোদিত হয়েছে।'});}const allowed=['confirmed','packing','ready_for_hub','handed_to_courier','in_transit','delivered','returned','cancelled'];if(!allowed.includes(b.status))return fail('অবৈধ অর্ডার স্ট্যাটাস।');await db().sql`UPDATE orders SET status=${b.status},courier_name=${String(b.courierName||'')},tracking_id=${String(b.trackingId||'')},courier_note=${String(b.courierNote||'')},updated_at=NOW(),hub_dropoff_at=CASE WHEN ${b.status}='handed_to_courier' THEN NOW() ELSE hub_dropoff_at END,delivered_at=CASE WHEN ${b.status}='delivered' THEN NOW() ELSE delivered_at END WHERE id=${id}`;return json({ok:true});}
 if(path==='delivery-zones'&&method==='GET'){const rows=await db().sql`SELECT id,name,fee FROM delivery_zones WHERE active=true ORDER BY name`;return json(rows);}
 if(path==='admin/zones'&&method==='POST'){const denied=needAdmin(req);if(denied)return denied;const b=await body(req);if(!b.name||!Number.isFinite(Number(b.fee))||Number(b.fee)<0)return fail('এলাকা ও সঠিক ডেলিভারি চার্জ দিন।');const rows=await db().sql`INSERT INTO delivery_zones(name,fee) VALUES(${String(b.name)},${Number(b.fee)}) RETURNING id,name,fee`;return json(rows[0],201);}
 if(path==='store-config'&&method==='GET')return json({bkashNumber:process.env.BKASH_RECEIVE_NUMBER||'01806288197'});
 if(path==='products'&&method==='GET'){const rows=await db().sql`SELECT id,name,description,price,image_url FROM products WHERE active=true ORDER BY id DESC`;return json(rows);}
 if(path==='orders'&&method==='GET'){const u=await user(req);if(!u)return fail('লগইন করুন।',401);const rows=await db().sql`SELECT o.id,o.total,o.subtotal,o.delivery_fee,o.advance_due,o.cod_due,o.status,o.payment_method,o.payment_status,o.tracking_id,o.courier_name,o.district,o.upazila,o.area,o.address,o.location_url,o.created_at,(SELECT json_agg(json_build_object('product_id',oi.product_id,'product_name',oi.product_name)) FROM order_items oi WHERE oi.order_id=o.id) AS items FROM orders o WHERE o.customer_id=${u.id} ORDER BY o.id DESC`;return json(rows);}
 if(path==='orders'&&method==='POST'){
  const u=await user(req);if(!u)return fail('অর্ডার করতে আগে লগইন করুন।',401);const b=await body(req);if(!Array.isArray(b.items)||!b.items.length||!b.address||!b.phone||!b.district||!b.upazila||!b.area)return fail('কার্ট, জেলা, উপজেলা/থানা, এলাকা, পূর্ণ ঠিকানা ও ফোন নম্বর প্রয়োজন।');
  if(b.paymentMethod!=='bkash_manual')return fail('এই checkout-এ আপাতত bKash অগ্রিম + COD বাকি টাকা গ্রহণ করা হচ্ছে।');
  if(!b.senderNumber||!b.trxId)return fail('bKash Sender Number এবং Transaction ID দিন।');
  const ids=b.items.map(x=>Number(x.id));if(ids.some(x=>!Number.isInteger(x)||x<1))return fail('অবৈধ পণ্য।');
  const products=await db().sql`SELECT id,name,price FROM products WHERE active=true AND id=ANY(${ids})`;if(products.length!==new Set(ids).size)return fail('কিছু পণ্য পাওয়া যায়নি।');
  let subtotal=0;for(const item of b.items){const p=products.find(x=>x.id===Number(item.id));const q=Math.max(1,Math.min(20,Number(item.quantity)||1));subtotal+=Number(p.price)*q;}
  const zones=await db().sql`SELECT id,fee FROM delivery_zones WHERE id=${Number(b.zoneId)||-1} AND active=true`;if(!zones[0])return fail('ডেলিভারি এলাকা নির্বাচন করুন।');const fee=Number(zones[0].fee);const advance=Number((subtotal*0.5+fee).toFixed(2));const codDue=Number((subtotal*0.5).toFixed(2));const total=Number((subtotal+fee).toFixed(2));
  const created=await db().sql`INSERT INTO orders(customer_id,total,subtotal,delivery_fee,advance_due,cod_due,address,phone,payment_method,payment_status,status,bkash_sender,trx_id,delivery_zone_id,district,upazila,area,location_url) VALUES(${u.id},${total},${subtotal},${fee},${advance},${codDue},${b.address},${b.phone},'bkash_manual','pending_verification','pending_payment',${String(b.senderNumber)},${String(b.trxId)},${zones[0].id},${String(b.district)},${String(b.upazila)},${String(b.area)},${String(b.locationUrl||'')}) RETURNING id`;
  const order=created[0];for(const item of b.items){const p=products.find(x=>x.id===Number(item.id));await db().sql`INSERT INTO order_items(order_id,product_id,product_name,unit_price,quantity) VALUES(${order.id},${p.id},${p.name},${p.price},${Math.max(1,Math.min(20,Number(item.quantity)||1))})`;}
  return json({orderId:order.id,paymentStatus:'pending_verification',advanceDue:advance,codDue:codDue,deliveryFee:fee},201);
 }
 if(path==='payment/ssl/success'&&method==='POST'||path==='payment/ssl/ipn'&&method==='POST'){
  const form=await req.formData(),val=form.get('val_id'),orderId=Number(form.get('value_a'));if(!val||!orderId)return fail('Invalid payment callback.');
  const {SSLCOMMERZ_STORE_ID:id,SSLCOMMERZ_STORE_PASSWORD:pass,SSLCOMMERZ_SANDBOX:sandbox}=process.env;const root=sandbox==='false'?'https://securepay.sslcommerz.com':'https://sandbox.sslcommerz.com';
  const check=await fetch(`${root}/validator/api/validationserverAPI.php?${new URLSearchParams({val_id:String(val),store_id:id,store_passwd:pass,format:'json'})}`);const v=await check.json();
  const orders=await db().sql`SELECT total FROM orders WHERE id=${orderId}`;if(v.status==='VALID'&&orders[0]&&Number(v.amount)===Number(orders[0].total)){await db().sql`UPDATE orders SET payment_status='paid',status='confirmed',provider_ref=${String(v.tran_id||val)} WHERE id=${orderId}`;}
  return path.endsWith('/ipn')?json({ok:true}):Response.redirect(`${baseUrl(req)}/?payment=success`,303);
 }
 if(path==='payment/ssl/fail'||path==='payment/ssl/cancel')return Response.redirect(`${baseUrl(req)}/?payment=failed`,303);
 if(path==='payment/bkash/callback'&&method==='GET'){
  const u=await user(req),url=new URL(req.url),paymentID=url.searchParams.get('paymentID'),status=url.searchParams.get('status'),orderId=Number(url.searchParams.get('order'));
  if(status!=='success'||!paymentID)return Response.redirect(`${baseUrl(req)}/?payment=failed`,303);
  const {BKASH_BASE_URL,BKASH_APP_KEY,BKASH_APP_SECRET,BKASH_USERNAME,BKASH_PASSWORD}=process.env;const root=BKASH_BASE_URL.replace(/\/$/,'');
  const tr=await fetch(`${root}/tokenized/checkout/token/grant`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',username:BKASH_USERNAME,password:BKASH_PASSWORD,'X-App-Key':BKASH_APP_KEY},body:JSON.stringify({app_key:BKASH_APP_KEY,app_secret:BKASH_APP_SECRET})});const tok=await tr.json();
  const ex=await fetch(`${root}/tokenized/checkout/execute`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:tok.id_token,'X-App-Key':BKASH_APP_KEY},body:JSON.stringify({paymentID})});const result=await ex.json();
  const rows=await db().sql`SELECT total FROM orders WHERE id=${orderId}`;if(result.transactionStatus==='Completed'&&rows[0]&&Number(result.amount)===Number(rows[0].total))await db().sql`UPDATE orders SET payment_status='paid',status='confirmed',provider_ref=${result.trxID} WHERE id=${orderId}`;
  return Response.redirect(`${baseUrl(req)}/?payment=${result.transactionStatus==='Completed'?'success':'failed'}`,303);
 }
 return fail('API route not found.',404);
}
function baseUrl(req){return process.env.URL||new URL(req.url).origin;}
export default async (req,context)=>{try{if(!secret()&&req.url.includes('/auth/'))return fail('JWT_SECRET is not configured.',500);return await route(req,context);}catch(e){console.error(e);return fail('Server error. Check Netlify function logs and database setup.',500)}};
