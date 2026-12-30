// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The newest page of a conversation, put under the older pages already on screen. `next` leads to what is older still.
 * Without a message in common there may be a gap, so the newest page then stands alone.
 */
export function mergeLatest({items:old,next:oldNext},{items:page,next}){
 if(!old?.length)return {items:page,next};
 if(!page.length)return next?{items:old,next:oldNext}:{items:[],next:null};
 const ids=new Set(page.map(message=>message.id)),at=old.findIndex(message=>ids.has(message.id));
 return at<0||!next?{items:page,next}:{items:[...old.slice(0,at),...page],next:oldNext};
}
