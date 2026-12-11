// Human-readable review recipes; every recipe delegates to a production controller.
export const PREVIEW_ANIMATIONS=Object.freeze([
  {id:'welcome',group:'Welcome',label:'Dock welcome',kind:'entrance',description:'Climb onto the real dock, turn and wave, walk toward Andy, then return to ordinary life.',duration:'Full sequence'},
  {id:'idle',group:'Ben · movement',label:'Stand & idle',kind:'motion',description:'Review the approved breathing and blinking idle on clear ground.',duration:'Holds until stopped'},
  {id:'walk',group:'Ben · movement',label:'Walk across the ground',kind:'motion',description:'Use ordinary grounded navigation and the approved distance-driven walk cadence.',duration:'One crossing'},
  {id:'run',group:'Ben · movement',label:'Run across the ground',kind:'motion',description:'Review the normal running gait along a clear temporary route.',duration:'One crossing'},
  {id:'jump',group:'Ben · movement',label:'Standing jump',kind:'motion',description:'Review the native stationary jump, fall and landing recovery.',duration:'One jump'},
  {id:'greet',group:'Ben · gestures',label:'Turn & wave',kind:'expression',description:'The full approved greeting, including the turn toward the visitor and back.',duration:'4.36 seconds'},
  {id:'wave',group:'Ben · gestures',label:'Side wave',kind:'expression',description:'A short wave from the standing side pose.',duration:'One take'},
  {id:'think',group:'Ben · gestures',label:'Think',kind:'expression',description:'Pause for the approved thinking gesture.',duration:'One take'},
  {id:'stretch',group:'Ben · gestures',label:'Standing stretch',kind:'expression',description:'Play the full standing stretch and recovery.',duration:'One take'},
  {id:'turnTowardViewer',group:'Ben · gestures',label:'Turn toward visitor',kind:'expression',description:'Inspect the transition from side profile to the front-facing pose.',duration:'One take'},
  {id:'frontIdle',group:'Ben · gestures',label:'Face the visitor',kind:'expression',description:'Review the approved front-facing hold.',duration:'One take'},
  {id:'turnAwayFromViewer',group:'Ben · gestures',label:'Turn back to the world',kind:'expression',description:'Inspect the return to the standing side pose.',duration:'One take'},
  {id:'pet',group:'Ben · activities',label:'Pet Andy',kind:'activity',description:'Stage a clear contact point and use the real pet controller and Andy’s normal wag.',duration:'One take'},
  {id:'sit',group:'Ben · activities',label:'Sit on the ground',kind:'activity',description:'Sit down and hold the approved grounded posture. Stop or choose another take to leave.',duration:'Holds until stopped'},
  {id:'rest',group:'Ben · activities',label:'Lie down & rest',kind:'activity',description:'Sit, lie down, then hold the resting pose.',duration:'Holds until stopped'},
  {id:'sleep',group:'Ben · activities',label:'Go to sleep',kind:'activity',description:'Review the complete transition into sleeping on the ground.',duration:'Holds until stopped'},
  {id:'wake',group:'Ben · activities',label:'Wake up',kind:'activity',description:'Stage the sleeping pose, then play its approved wake and standing recovery.',duration:'One take'},
  {id:'look',group:'Ben · activities',label:'Look around',kind:'intention',description:'The approved standing observation clip on clear ground.',duration:'One take'},
  {id:'read',group:'Ben · activities',label:'Read on a rock',kind:'study',description:'Approach a temporary seat, complete the sit-down, then read with the approved irregular cadence.',duration:'Holds until stopped'},
  {id:'sketch',group:'Ben · activities',label:'Sketch on a rock',kind:'study',description:'Approach a temporary seat, sit down, then use the approved sketching poses.',duration:'Holds until stopped'},
  {id:'lean',group:'Ben · activities',label:'Lean · needs a certified surface',kind:'unavailable',description:'This scene has no approved leaning contact. Existing leaning behavior stays protected.',duration:'Unavailable here',unavailable:'Leaning needs an approved contact surface. This scene does not provide one.'},
  {id:'playBow',group:'Andy',label:'Play bow & wag',kind:'expression',description:'Andy bows on clear ground and completes the normal wag and recovery.',duration:'One take'},
  {id:'dogStretch',group:'Andy',label:'Andy’s stretch',kind:'expression',description:'Review Andy’s approved full stretch and return to standing.',duration:'One take'},
  {id:'inviteFetch',group:'Andy',label:'Fetch invitation',kind:'expression',description:'Andy turns toward Ben and plays the approved fetch invitation.',duration:'One take'},
  {id:'fetch',group:'Together',label:'Fetch a stick',kind:'fetch',description:'Use a temporary stick and the real pickup, throw, retrieve, return and pet reward sequence.',duration:'Full sequence'},
  {id:'cross',group:'Traversal',label:'Walk over an object',kind:'traversal',description:'Use a temporary contact fixture to review the existing ground traversal.',duration:'One crossing'},
  {id:'climb',group:'Traversal',label:'Climb onto an object',kind:'traversal',description:'Review the supported ascent and its exact contact anchors.',duration:'One ascent'},
  {id:'descend',group:'Traversal',label:'Climb down',kind:'traversal',description:'Start on the temporary support and review the supported descent.',duration:'One descent'},
])
export const previewAnimation=id=>PREVIEW_ANIMATIONS.find(a=>a.id===id)
export const PREVIEW_PHASES={ready:'Ready',waitingForDock:'Waiting for the dock',gripReveal:'Hands appearing',grip:'Gripping the dock',peek:'Peeking over the edge',pull:'Pulling up',hoist:'Climbing onto the dock',recover:'Recovering',climbEndpoint:'Standing on the dock',dockSettle:'Settling on the dock',greet:'Turning & waving',depthWalk:'Walking into the landscape',groundApproach:'Approaching Andy',groundSettle:'Settling beside Andy',groundedPet:'Petting Andy',autonomous:'Ready',idle:'Standing & idle',walk:'Walking',run:'Running',jump:'Jumping',fall:'Falling',land:'Landing',groundSit:'Sitting down',groundSitHold:'Sitting',lieDown:'Lying down',lieIdle:'Resting',sleep:'Sleeping',wakeUp:'Waking up',petDog:'Petting Andy',read:'Reading',sketch:'Sketching',ledgeSitDown:'Sitting down',ledgeDangle:'Seated',walking:'Walking'}
export function previewPhaseLabel(phase){return PREVIEW_PHASES[phase]??phase?.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ')??'Ready'}
