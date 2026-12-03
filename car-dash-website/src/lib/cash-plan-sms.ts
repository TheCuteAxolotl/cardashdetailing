import {syncPlanBookings} from "@/lib/cash-bookings";
import {prisma} from "@/lib/prisma";
import {isTemporary,notifyCustomer} from "@/lib/notify/notify";
import {bookingPhoneWasReleased} from "@/lib/phone-release";
import {chicagoDay,nextPlanService,prettyDay,type CashPlan} from "@/lib/cash-maintenance";
export const cashPrefix="owner:cash-maintenance:";
type Kind="activation"|"reminder";
export function smsKey(plan:CashPlan,kind:Kind,date:string){
  return "owner:cash-sms:"+plan.id+":"+kind+":"+(kind==="activation"?plan.schedule?.enabledAt:date);
}
export async function notifyPlan(plan:CashPlan,kind:Kind,date:string){
  const schedule=plan.schedule;
  if(plan.ended||plan.pausedAt||!schedule)return "off";
  const key=smsKey(plan,kind,date);
  const existing=await prisma.siteContent.findUnique({where:{key}});
  if(existing){
    if(!existing.value.startsWith("retry:")||Number(existing.value.slice(6))>Date.now())return existing.value;
    const claim=await prisma.siteContent.updateMany({where:{key,value:existing.value},data:{value:"sending"}});
    if(!claim.count)return "sending";
  }else{
    try{await prisma.siteContent.create({data:{key,value:"sending"}})}
    catch(e){if(e&&typeof e==="object"&&"code" in e&&e.code==="P2002")return "sending";throw e}
  }
  const row=await prisma.siteContent.findUnique({where:{key:cashPrefix+plan.id}});
  const current:CashPlan|undefined=row&&JSON.parse(row.value);
  if(!current||current.ended||current.pausedAt||current.skipped?.includes(date.slice(0,7))||current.schedule?.enabledAt!==schedule.enabledAt||await bookingPhoneWasReleased(schedule.phone,schedule.enabledAt)){
    await prisma.siteContent.update({where:{key},data:{value:"suppressed"}});return "suppressed";
  }
  // The month's plan booking decides: if it was canceled (e.g. replaced by a booking made
  // by hand, or a duplicate) or its reminders were switched off, the plan reminder is not
  // sent — the real appointment gets its own reminder instead.
  if(kind==="reminder"){
    const bookingId="monthly-"+plan.id+"-"+date.slice(0,7);
    const booking=await prisma.booking.findUnique({where:{id:bookingId},select:{status:true}});
    const off=await prisma.siteContent.findUnique({where:{key:"booking-reminders-off:"+bookingId},select:{key:true}});
    if(!booking||booking.status==="cancelled"||off){
      await prisma.siteContent.update({where:{key},data:{value:off?"reminders_off":"superseded"}});return off?"reminders_off":"superseded";
    }
  }
  const amount=(plan.cents/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
  const body=kind==="activation"
    ? "Hi "+plan.customer+", your Car Dash Detailing monthly plan is active at "+amount+" per month, payable in cash. Your next detail is "+prettyDay(date)+"."
    : "Hi "+plan.customer+", a reminder from Car Dash Detailing: your monthly detail is "+prettyDay(date)+". Your plan is "+amount+" per month, payable in cash.";
  // Text only with the customer's own SMS consent; email either way.
  const user=current.userId?await prisma.user.findUnique({where:{id:current.userId},select:{email:true}}):null;
  const planBooking=user?.email?null:await prisma.booking.findFirst({where:{id:{startsWith:"monthly-"+plan.id+"-"},customerEmail:{not:""}},select:{customerEmail:true}});
  const result=await notifyCustomer({
    type:"recurring_reminder",key,customerName:plan.customer,phone:schedule.phone,email:user?.email||planBooking?.customerEmail||null,
    sms:{body},
    email_:{subject:kind==="activation"?"Your Car Dash monthly plan is active":"Reminder: your monthly Car Dash detail",content:{
      preheader:"Your next monthly detail is "+prettyDay(date)+".",
      heading:kind==="activation"?"Your monthly plan is active":"Your monthly detail is coming up",
      greeting:"Hi "+plan.customer.split(" ")[0]+",",
      intro:kind==="activation"?"Thanks for joining the Car Dash monthly plan.":"A quick reminder about your next monthly detail.",
      rows:[{label:"Next detail",value:prettyDay(date)+(schedule.time?" at "+schedule.time:"")},{label:"Location",value:schedule.address||""},{label:"Plan",value:amount+" per month, payable in cash"}],
    }},
  });
  const delivered=result.sms.status==="sent"||result.email.status==="sent"||result.sms.status==="duplicate"||result.email.status==="duplicate";
  // Retry in an hour only for temporary problems (Twilio/Gmail hiccups). If the customer
  // simply can't be reached (no SMS consent and no email), stop: the owner was alerted once.
  const temporary=[result.sms,result.email].some(r=>r.status==="failed"&&isTemporary(r.reason));
  const value=delivered?"sent:"+(result.sms.id||result.email.id||"ok"):temporary?"retry:"+String(Date.now()+3600000):"unreachable";
  await prisma.siteContent.update({where:{key},data:{value}});
  return value;
}
export async function runCashNotifications(){
  const today=chicagoDay();
  const hour=Number(new Intl.DateTimeFormat("en-US",{hour:"2-digit",hourCycle:"h23",timeZone:"America/Chicago"}).format(new Date()));
  if(hour<9||hour>=19)return {checked:0};
  const rows=await prisma.siteContent.findMany({where:{key:{startsWith:cashPrefix}}});
  let failed=0;
  for(const row of rows){
    const plan:CashPlan=JSON.parse(row.value);if(!plan.schedule)continue;
    try{
      await syncPlanBookings(plan.id);
      if(plan.ended||plan.pausedAt)continue;
      const date=nextPlanService(plan,today);
      const activation=await notifyPlan(plan,"activation",date);
      const days=Math.round((Date.parse(date)-Date.parse(today))/86400000);
      if(activation.startsWith("sent:")&&days>=1&&days<=plan.schedule.lead){
        await notifyPlan(plan,"reminder",date);
      }
    }catch{failed++}
  }
  return {checked:rows.length,failed};
}