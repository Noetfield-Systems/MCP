// Judge.me read-only product review adapter. No merchant secrets are logged or returned.
export const JUDGEME_SCOPES='read_products read_reviews';
export const JUDGEME_MAX_PAGES=20;
export const JUDGEME_PAGE_SIZE=50;

const productHandle=value=>{
  if(typeof value!=='string'||!/^[a-z0-9][a-z0-9-]{0,149}$/.test(value))throw Error('INVALID_PRODUCT_HANDLE');
  return value;
};
const numeric=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?String(value):null;
const plain=value=>{
  if(typeof value!=='string')return '';
  return value.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,' ')
    .replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ')
    .replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
    .replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[redacted-email]')
    .replace(/\b(?:\+?\d[\d ().-]{7,}\d)\b/g,'[redacted-phone]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'[redacted-ip]');
};
export function sanitizeReview(review,product){
  const rating=Number(review?.rating), reviewId=numeric(review?.id);
  if(!reviewId||!Number.isInteger(rating)||rating<1||rating>5)throw Error('INVALID_REVIEW_DATA');
  const date=review?.created_at;
  if(typeof date!=='string'||!Number.isFinite(Date.parse(date)))throw Error('INVALID_REVIEW_DATE');
  return {
    review_id:reviewId,product_id:String(product.id),rating,
    title:plain(review.title).slice(0,180),
    excerpt:plain(review.body).slice(0,600),
    created_at:new Date(date).toISOString(),
    verified:typeof review.verified_buyer==='boolean'?review.verified_buyer:
      review.verified==='buyer'?true:review.verified===false?false:null
  };
}
export function isPublished(review){
  // Judge.me Partnerships confirmed this is the authoritative publication flag.
  return review?.published===true;
}
const externalId=value=>{
  if(typeof value==='number'&&!Number.isSafeInteger(value))return null;
  const id=typeof value==='string'||typeof value==='number'?String(value):'';
  return /^[1-9][0-9]*$/.test(id)?id:null;
};
export function assertProductMatch(review,product){
  const actual=externalId(review?.product_external_id),expected=externalId(product?.external_id);
  if(!actual||!expected)throw Error('PRODUCT_IDENTITY_UNVERIFIABLE');
  if(actual!==expected)throw Error('PRODUCT_SCOPE_MISMATCH');
}
export async function resolveJudgeProduct(handle,request,accessToken){
  productHandle(handle);
  // The negative-ID route returns 404 for OAuth according to the provider.
  // Enumerate the authorized catalog using the documented products collection.
  const seen=new Set();
  for(let page=1;page<=JUDGEME_MAX_PAGES;page++){
    const data=await request('/products',{page:String(page),per_page:String(JUDGEME_PAGE_SIZE)},accessToken);
    if(!Array.isArray(data?.products)||data.products.length>JUDGEME_PAGE_SIZE)throw Error('INVALID_PRODUCT_PAGE');
    if(data.current_page!==undefined&&Number(data.current_page)!==page)throw Error('PAGINATION_MISMATCH');
    for(const item of data.products){
      const id=numeric(item?.id);
      if(!id)throw Error('INVALID_PRODUCT_DATA');
      if(seen.has(id))throw Error('DUPLICATE_PRODUCT_PAGE');
      seen.add(id);
    }
    const matches=data.products.filter(item=>item.handle===handle);
    if(matches.length>1)throw Error('PRODUCT_HANDLE_AMBIGUOUS');
    if(matches.length===1){
      const item=matches[0],id=numeric(item.id),external_id=externalId(item.external_id);
      if(!external_id)throw Error('PRODUCT_IDENTITY_UNVERIFIABLE');
      return {id,handle,external_id};
    }
    if(data.products.length<JUDGEME_PAGE_SIZE)throw Error('PRODUCT_NOT_FOUND');
  }
  throw Error('PRODUCT_LOOKUP_INCOMPLETE');
}
export async function loadPublishedReviews(product,request,accessToken,{maxPages=JUDGEME_MAX_PAGES}={}){
  const results=[],seen=new Set();
  if(!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>JUDGEME_MAX_PAGES)throw Error('INVALID_PAGE_CAP');
  for(let page=1;page<=maxPages;page++){
    const data=await request('/reviews',{product_id:product.id,published:'true',
      page:String(page),per_page:String(JUDGEME_PAGE_SIZE)},accessToken);
    if(!data||!Array.isArray(data.reviews)||data.reviews.length>JUDGEME_PAGE_SIZE)throw Error('INVALID_REVIEW_PAGE');
    if(data.current_page!==undefined&&Number(data.current_page)!==page)throw Error('PAGINATION_MISMATCH');
    for(const review of data.reviews){
      if(!isPublished(review))continue;
      // Invalid product_id can return the entire shop. Never include a different product.
      try{assertProductMatch(review,product);}catch(error){
        if(error.message==='PRODUCT_SCOPE_MISMATCH')continue;
        throw error;
      }
      const cleaned=sanitizeReview(review,product);
      if(seen.has(cleaned.review_id))throw Error('DUPLICATE_REVIEW_PAGE');
      seen.add(cleaned.review_id);results.push(cleaned);
    }
    if(data.reviews.length<JUDGEME_PAGE_SIZE)return {reviews:results,complete:true,pages_fetched:page};
  }
  // Do not certify aggregates based on a capped page sample.
  return {reviews:results,complete:false,pages_fetched:maxPages};
}
export async function productRatingSummary({product_handle},request,accessToken,opts){
  const product=await resolveJudgeProduct(product_handle,request,accessToken);
  const data=await loadPublishedReviews(product,request,accessToken,opts);
  const counts={'1':0,'2':0,'3':0,'4':0,'5':0};
  for(const r of data.reviews)counts[String(r.rating)]++;
  const total=data.reviews.length;
  return {product_id:product.id,product_handle:product.handle,
    average_rating:data.complete&&total?Math.round(data.reviews.reduce((n,r)=>n+r.rating,0)/total*100)/100:null,
    published_review_count:data.complete?total:null,
    rating_distribution:data.complete?counts:null,
    inspected_published_count:total,complete:data.complete,
    retrieved_at:new Date().toISOString(),source:'Judge.me API'};
}
export async function publishedReviewEvidence({product_handle,limit=5,rating},request,accessToken,opts){
  if(!Number.isInteger(limit)||limit<1||limit>10)throw Error('INVALID_LIMIT');
  if(rating!==undefined&&(!Number.isInteger(rating)||rating<1||rating>5))throw Error('INVALID_RATING');
  const product=await resolveJudgeProduct(product_handle,request,accessToken);
  const data=await loadPublishedReviews(product,request,accessToken,opts);
  const selected=data.reviews.filter(r=>rating===undefined||r.rating===rating)
    .sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.review_id.localeCompare(a.review_id)).slice(0,limit);
  return {product_id:product.id,product_handle:product.handle,reviews:selected,
    complete:data.complete,ordering:data.complete?'recent_first':'sample_only_not_guaranteed_recent',
    retrieved_at:new Date().toISOString(),source:'Judge.me API'};
}
