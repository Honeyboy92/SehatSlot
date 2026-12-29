// Synthetic user-verifying authenticator for the isolated integration suite.
// This key exists only in memory. No browser or production account is involved.
const { generateKeyPairSync,randomBytes,createHash,sign }=require('node:crypto')
const {isoCBOR}=require('@simplewebauthn/server/helpers')
const sha=value=>createHash('sha256').update(value).digest()
const b64=value=>Buffer.from(value).toString('base64url')
module.exports=function fixture(){
  const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'})
  const jwk=publicKey.export({format:'jwk'})
  const cose=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]))
  const id=randomBytes(32)
  const credential={id:b64(id),rawId:b64(id),type:'public-key',clientExtensionResults:{}}
  const client=(type,challenge,origin)=>Buffer.from(JSON.stringify({type,challenge,origin,crossOrigin:false}))
  const rp=sha('test.invalid')
  return {
    registration(challenge){
      const authData=Buffer.concat([rp,Buffer.from([69,0,0,0,0]),Buffer.alloc(16),Buffer.from([0,id.length]),id,cose])
      const attestation=isoCBOR.encode(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]]))
      return {...credential,response:{attestationObject:b64(attestation),clientDataJSON:b64(client('webauthn.create',challenge,'https://test.invalid')),transports:['internal']}}
    },
    assertion(challenge,origin='https://test.invalid',verified=true,count=1){
      const clientData=client('webauthn.get',challenge,origin)
      const data=Buffer.concat([rp,Buffer.from([verified?5:1,0,0,0,count])])
      const signature=sign('sha256',Buffer.concat([data,sha(clientData)]),privateKey)
      return {...credential,response:{authenticatorData:b64(data),clientDataJSON:b64(clientData),signature:b64(signature)}}
    }
  }
}
