'use strict';
// Test reference model, not a production host or a ChatGPT/Muse API.
// No network, persistence or participant data. It models single-threaded atomic host transitions.
const eligible = Object.freeze([1,8,9,12,14,15,16,17,21,22,23,24,25]);
const qualifies = a => a === 'C' || a === 'D';
class AnchorContract {
  constructor({privateRoute = true, participant = 'fictional-owner'} = {}) {
    this.privateRoute=privateRoute; this.participant=participant; this.session=1;
    this.answers=Array(25).fill(undefined); this.revisions=Array(25).fill(0);
    this.anchor=null; this.card=null; this.cardSeq=0; this.reportShown=false;
    this.safety=false; this.receipts=new Map(); this.shareApproved=false;
  }
  setAnswer(q, next, confirmed=true) {
    if (!confirmed || !this.privateRoute || this.safety || !Number.isInteger(q) || q<1||q>25) return false;
    if (!['A','B','C','D','skip','text',undefined].includes(next)) return false;
    if (this.answers[q-1]===next) return true;
    this.answers[q-1]=next; this.revisions[q-1]++;
    if (this.anchor?.q===q) this.anchor=null;
    if (this.card?.q===q) this.card=null;
    this.shareApproved=false; return true;
  }
  showReport(){if(!this.privateRoute||this.safety)return false;this.reportShown=true;return true;}
  choices(){return this.privateRoute&&this.reportShown&&!this.safety?eligible.filter(q=>qualifies(this.answers[q-1])):[];}
  get entry(){return this.choices().length?(this.anchor?'查看／修改／刪除事件':'補充一件事件（選填）'):null;}
  open(q,{replace=false}={}) {
    if(!this.choices().includes(q) || this.card || (this.anchor && !replace))return null;
    this.card=Object.freeze({participant:this.participant,session:this.session,q,rev:this.revisions[q-1],step:'anchor',version:++this.cardSeq});
    return this.card;
  }
  key(card,id){return Object.freeze({...card,submissionId:id});}
  id(k){return JSON.stringify([k.participant,k.session,k.q,k.rev,k.step,k.version,k.submissionId]);}
  current(k){
    const c=this.card;
    return !!c&&this.privateRoute&&!this.safety&&this.reportShown&&this.choices().includes(k.q)&&
      ['participant','session','q','rev','step','version'].every(f=>k[f]===c[f])&&this.revisions[k.q-1]===k.rev;
  }
  // Synchronous (atomic) reference; host is responsible for real atomic persistence.
  submit(k,payload,{lostReply=false}={}) {
    if(!k||typeof k.submissionId!=='string'||!k.submissionId)return 'rejected';
    const v=payload??{},text=typeof v.text==='string'?v.text.trim():'';
    const timing=v.timing??'未知';
    const fingerprint=JSON.stringify([text,timing,v.redactedConfirmed===true]);
    const id=this.id(k),prior=this.receipts.get(id);
    if(prior)return prior.fingerprint===fingerprint?(lostReply?'unknown':prior.result):'rejected';
    if(!this.current(k)||!text||!['近期','長期','未知'].includes(timing)||v.redactedConfirmed!==true){
      this.receipts.set(id,{fingerprint,result:'rejected'});return 'rejected';
    }
    this.anchor=Object.freeze({q:k.q,rev:k.rev,text,timing});
    this.card=null;this.shareApproved=false;this.receipts.set(id,{fingerprint,result:'accepted'});
    return lostReply?'unknown':'accepted';
  }
  lookup(k){return this.receipts.get(this.id(k))?.result??'unknown';}
  cancel(card,{confirmedInvalidation=true}={}) {
    if(!confirmedInvalidation||this.card!==card)return false;
    this.card=null;return true; // no mutation to saved anchor or answers
  }
  deleteAnchor({confirmed=false}={}) {
    if(!confirmed||!this.privateRoute||this.safety)return false;
    this.anchor=null;this.card=null;this.shareApproved=false;return true;
  }
  danger(){this.safety=true;this.card=null;this.shareApproved=false;} // explicit safety disclosure signal, not a text classifier
  restart({confirmed=false}={}) {
    if(!confirmed)return false;
    this.session++;this.answers.fill(undefined);this.revisions.fill(0);this.anchor=null;this.card=null;
    this.receipts.clear();this.reportShown=false;this.shareApproved=false; // safety remains active until handled
    return true;
  }
  report(){
    if(!this.privateRoute||this.safety||!this.reportShown)return null;
    if(!this.anchor)return {sections:['原回答','其他合理解釋','已知／未知']};
    return {sections:['原回答','事件錨點（本人自述，時段）','其他合理解釋','已知／未知'],event:this.anchor};
  }
  sharedSummary(){return null;} // fixture never exports a raw anchor; ordinary host-approved minimal summaries remain a separate V1.6 flow.
}
module.exports={eligible,AnchorContract};
