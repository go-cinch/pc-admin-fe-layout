export const auditProfileFields = {
  login:
    'id,occurred_at,username,status,user_agent,ip,duration_ms,outcome,operation',
  operation:
    'id,occurred_at,username,status,user_agent,ip,duration_ms,module,method,path,operation,resource_id',
} as const;
// Details use the recorded actor ID for investigation. Operation
// payloads are needed only for operation details, not login attempts.
export const auditDetailFields = {
  login:
    'id,occurred_at,kind,user_id,username,module,method,path,ip,user_agent,trace_id,error_code,status,duration_ms,outcome,operation',
  operation:
    'id,occurred_at,kind,user_id,username,module,method,path,ip,user_agent,trace_id,error_code,status,duration_ms,operation,resource_type,resource_id,request_params,response_params,step_up_fingerprint,step_up_verified_at',
} as const;
export function auditListFields(kind:'login'|'operation',columns:readonly string[]){
  const fixed=kind==='login'?['operation']:['module','method','path','operation'];
  return [...new Set(['id','occurred_at',...fixed,...columns.map(key=>key==='client'?'user_agent':key),...(kind==='login'&&columns.includes('status')?['outcome']:[])])].join(',');
}
