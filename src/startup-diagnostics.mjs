import {writeSync} from 'node:fs';

// A closed vocabulary only. Never inspect or emit error.message, stack,
// cause, URLs, environment, parameters or customer data.
export const STARTUP_PHASES = Object.freeze([
  'server_import','database_init','native_chat_init','managed_inference_init',
  'workspace_assets_init','workflow_init','workflow_recovery_start','organizations_init','server_init'
]);
const phases=new Set(STARTUP_PHASES);
const errorTypes=new Set(['Error','TypeError','SyntaxError','ReferenceError','RangeError','AggregateError','AbortError']);
const safeCodes=new Set([
  'ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH',
  'ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','ERR_INVALID_ARG_TYPE','ERR_INVALID_URL','EACCES','ENOMEM',
  'DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','CERT_HAS_EXPIRED',
  '08000','08001','08003','08004','08006','08P01','28000','28P01','3D000','3F000',
  '42501','42P01','42703','23505','23503','23502','22P02','53300','57P01','57014',
  '40001','40P01','XX000','P0001','25006','55P03','42P07'
]);
const safePhase=p=>phases.has(p)?p:'server_init';
function safeField(value,key){
  try{const v=value?.[key];return typeof v==='string'?v:null;}catch{return null;}
}
export function startupFailureEvent(phase,error){
  const name=safeField(error,'name'),code=safeField(error,'code');
  return {event:'FOUNDRY_BOOT_STAGE_FAILED',phase:safePhase(phase),
    error_type:errorTypes.has(name)?name:'UNKNOWN',error_code:safeCodes.has(code)?code:'UNCLASSIFIED'};
}
function defaultEmit(event){
  // Synchronous bounded stderr write survives immediate fail-closed exit.
  try{writeSync(2,JSON.stringify(event)+'\n');}catch{}
}
export class FoundryBootFailure extends Error {
  constructor(phase){super('FOUNDRY_BOOT_STAGE_FAILED');this.name='FoundryBootFailure';this.phase=safePhase(phase);}
}
export function reportStartupFailure(phase,error,emit=defaultEmit){
  try{if(error instanceof FoundryBootFailure)return error;}catch{}
  try{emit(startupFailureEvent(phase,error));}catch{}
  return new FoundryBootFailure(phase);
}
export async function startupStep(phase,fn,emit){
  try{return await fn();}catch(error){throw reportStartupFailure(phase,error,emit);}
}
export function startupStepSync(phase,fn,emit){
  try{return fn();}catch(error){throw reportStartupFailure(phase,error,emit);}
}
