# NIXO — Netlify Store (50% Advance + Hub Drop-off Courier)

এই সংস্করণে NIXO-এর checkout ও order workflow আপনার সিদ্ধান্ত অনুযায়ী সাজানো হয়েছে:

- Customer account login ছাড়া checkout করা যাবে না।
- গ্রাহক পণ্যমূল্যের ৫০% + সম্পূর্ণ delivery charge bKash Send Money-তে অগ্রিম দেবেন।
- বাকি ৫০% পণ্যমূল্য কুরিয়ার ডেলিভারির সময় COD হিসেবে সংগ্রহ করবে।
- গ্রাহক bKash Sender Number ও TrxID জমা দেবেন। TrxID জমা দিলেই পেমেন্ট নিশ্চিত হবে না; Admin নিজের অনুমোদিত bKash account-এ টাকা মিলিয়ে তারপর approve করবেন।
- Merchant নিজে ফেনীর courier hub-এ parcel জমা দেবেন। Admin Panel-এ courier name, tracking ID ও status সংরক্ষণ করবেন।
- ডেলিভারি চার্জ: ফেনী ৳৬০, ঢাকা ৳১১০, অন্যান্য জেলা ৳১২০; Checkout-এ সম্পূর্ণ চার্জ অগ্রিমের সঙ্গে যোগ হয়।
- Checkout-এ জেলা, উপজেলা/থানা, এলাকা, পূর্ণ ঠিকানা ও ঐচ্ছিক Google Maps location link চাওয়া হয়।
- সম্ভাব্য ডেলিভারি সময় ৩–৫ দিন; কুরিয়ার/লোকেশনভেদে সময় পরিবর্তন হতে পারে।
- Admin Panel থেকে Facebook/Messenger-এর পুরোনো customer proof/review-এর লিংক ও ঐচ্ছিক image URL যুক্ত করা যায়।
- ক্রেতারা Delivered অর্ডারের পণ্যে রেটিং ও রিভিউ দিতে পারেন; Admin অনুমোদনের পর প্রকাশিত হয়।

## Netlify deploy (Android ফোন থেকেও করা যাবে)
1. ZIP extract করে GitHub repository-তে project-এর ভেতরের সব ফাইল upload করুন।
2. Netlify → Add new site → Import an existing project → GitHub repo নির্বাচন করুন।
3. Build command: `npm run build`; Publish directory: `dist`; Functions directory: `netlify/functions`.
4. Netlify Database enable করুন এবং migration `0001_nixo_schema.sql` এবং নতুন `0002_customer_proof_reviews_delivery.sql`—দুটিই প্রয়োগ হয়েছে নিশ্চিত করুন। আগের ডাটাবেসে 0001 আগে থেকেই চালানো থাকলে নতুন 0002 migration অবশ্যই চালাবেন।
5. Netlify Site configuration → Environment variables-এ নিচের ভেরিয়েবল দিন:
   - `JWT_SECRET` = দীর্ঘ, random, গোপন string (কমপক্ষে 32 অক্ষর)
   - `ADMIN_PASSWORD` = শক্তিশালী আলাদা Admin password
   - `BKASH_RECEIVE_NUMBER` = 01806288197 (আপনার অনুমোদিত bKash receiving account হলে তবেই ব্যবহার করুন)
   - `URL` = live Netlify site URL (Netlify সাধারণত নিজে সেট করে)
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` = Mobile OTP চালাতে চাইলে; না থাকলে email/password signup ব্যবহার করুন।
6. Save করে নতুন deploy দিন।

## প্রথম Admin setup
1. Live site-এর footer থেকে `ADMIN` চাপুন।
2. `ADMIN_PASSWORD` দিয়ে লগইন করুন।
3. `Delivery Zones` অংশে Feni, Dhaka বা অন্যান্য delivery area এবং সংশ্লিষ্ট charge যোগ করুন।
4. Checkout-এ zone না থাকলে customer অর্ডার দিতে পারবে না।

## অর্ডার পরিচালনা
1. Admin Panel-এ নতুন অর্ডার দেখুন।
2. Customer-এর Sender Number, TrxID এবং অগ্রিমের পরিমাণ নিজের bKash account statement/app-এ মিলিয়ে নিন।
3. টাকা সত্যিই পেলে `টাকা পেয়েছি — অগ্রিম অনুমোদন করুন` চাপুন। টাকা না পেলে approve করবেন না।
4. পণ্য প্যাক করে `Ready for hub` করুন।
5. নিজে courier hub-এ জমা দিয়ে courier নির্বাচন ও Tracking ID লিখে `SAVE COURIER DETAILS` চাপুন; status `Hub-এ কুরিয়ারে জমা` করুন।
6. Courier tracking অনুযায়ী `In transit`, পরে `Delivered` করুন। Customer account-এ tracking info দেখা যাবে।

## গুরুত্বপূর্ণ Courier নির্দেশনা
- এই build কুরিয়ার কোম্পানির API দিয়ে স্বয়ংক্রিয় parcel booking করে না। Merchant courier-এর নিজস্ব app/merchant portal বা hub counter-এ বুকিং করবেন এবং পাওয়া Tracking ID NIXO Admin Panel-এ লিখবেন।
- Courier-এর সঙ্গে আগে নিশ্চিত করুন তারা আপনার নির্ধারিত COD amount (পণ্যমূল্যের বাকি ৫০%) সংগ্রহ করে Merchant-কে settlement করতে পারবে কি না। তাদের COD fee, return fee, settlement time এবং Feni hub drop-off policy আলাদা করে যাচাই করুন।
- Delivery charge customer checkout-এ আগেই পরিশোধ করছে; courier COD amount-এ শুধু বাকি ৫০% product price থাকবে।

## Payment ও নিরাপত্তা
- এই workflow-এ bKash Send Money-এর TrxID ম্যানুয়ালি Admin যাচাই করেন; এটি automatic bKash Merchant API verification নয়।
- `BKASH_RECEIVE_NUMBER`-এ শুধু অনুমোদিত ব্যবসায়িক receiving number দিন। সাধারণ personal wallet-এ ব্যবসায়িক পেমেন্ট নেওয়া যাবে কি না bKash-এর কাছ থেকে লিখিতভাবে নিশ্চিত করুন।
- Customer-এর bKash PIN/OTP কখনো NIXO ওয়েবসাইটে চাইবেন না।
- Admin password ও JWT secret frontend code-এ রাখবেন না; শুধু Netlify Environment Variables-এ রাখবেন।
- বড় পরিসরে live করার আগে Netlify Function logs, database migration, HTTPS, backup, privacy policy, return/refund policy এবং courier COD agreement যাচাই করুন।

## Facebook / Messenger-এর পুরোনো customer proof যুক্ত করা
1. Admin Panel-এ `Facebook / Messenger Customer Proof` অংশে যান।
2. শিরোনাম, প্ল্যাটফর্ম, Facebook public post/review URL দিন। Messenger-এর ব্যক্তিগত chat link সাধারণত public-এ দেখা যায় না; তাই ক্রেতার অনুমতি নিয়ে screenshot নিরাপদ image hosting-এ তুলে তার image URL দিন, অথবা অনুমোদিত public post link দিন।
3. চাইলে caption ও screenshot image URL যোগ করুন।
4. Homepage-এর Customer Proof & Reviews অংশে লিংক দেখা যাবে।
5. কারও নাম, ফোন, ঠিকানা বা ব্যক্তিগত কথোপকথনের screenshot প্রকাশের আগে তার অনুমতি নিন; ব্যক্তিগত তথ্য ঢেকে দিন।

## Customer product reviews
- কেবল নিজের Delivered অর্ডারের পণ্যে customer review দিতে পারবে।
- Review প্রথমে Pending থাকবে; Admin অনুমোদন করলে Homepage-এ প্রকাশ হবে।

## Products
Products table-এ SQL দিয়ে প্রাথমিক পণ্য যোগ করা যায়:
```sql
INSERT INTO products(name,description,price,image_url) VALUES
('NIXO Essential Hoodie','Heavyweight winter hoodie',1890,'https://example.com/hoodie.jpg');
```

## Current scope
এই Admin Panel-এ অর্ডার review, advance payment approval, courier tracking/status এবং delivery-zone fee management রয়েছে। Product CRUD, banner/coupon management, automatic courier booking, automatic bKash verification এবং Nagad integration এই build-এ অন্তর্ভুক্ত নয়।
