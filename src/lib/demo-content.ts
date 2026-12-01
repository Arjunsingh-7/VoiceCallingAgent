/**
 * Content for the public "Talk to the bot" demo on the website: one fictional example business per
 * industry, with a realistic FAQ so the demo answers real questions. Pure data (no secrets, no customer
 * data). Every business here is invented for the demo.
 */
import type { IndustryId } from "./industries";

export type DemoIndustry = Exclude<IndustryId, "general" | "custom">;

export type DemoProfile = {
  industry: DemoIndustry;
  business: string;
  /** "f" / "m": picks Hindi verb forms (बोल रही / बोल रहा) and the browser voice. */
  gender: "f" | "m";
  /** Fields the demo asks for when the visitor wants to book (keys from the industry template). */
  bookingFields: { key: string; ask: string; askHi: string; label: string }[];
  /** Example questions shown as chips. */
  suggestions: string[];
  faq: string;
};

const TIME = { key: "preferred_time", ask: "What day and time suit you best?", askHi: "आपके लिए कौन सा दिन और समय ठीक रहेगा?", label: "Preferred time" };

export const DEMO_INDUSTRIES: DemoIndustry[] = ["real_estate", "travel", "healthcare", "household", "field_services", "marketing", "education"];

export const DEMO_PROFILES: Record<DemoIndustry, DemoProfile> = {
  real_estate: {
    industry: "real_estate",
    business: "Nestvara Homes",
    gender: "f",
    bookingFields: [
      { key: "intent", ask: "Are you looking to buy, rent or sell?", askHi: "आप property खरीदना, किराए पर लेना या बेचना चाहते हैं?", label: "Buy / rent / sell" },
      { key: "location", ask: "Which area or city are you interested in?", askHi: "आप किस area या शहर में देख रहे हैं?", label: "Location" },
      { key: "budget", ask: "What budget do you have in mind?", askHi: "आपका budget कितना है?", label: "Budget" },
      TIME,
    ],
    suggestions: ["Which projects do you have?", "Is a home loan available?", "Book a site visit", "2 BHK ki price kitni hai?"],
    faq: `# Nestvara Homes FAQ

## Which projects do you have right now?
We have three projects: Nestvara Greens in Whitefield, Bengaluru (2 and 3 BHK flats), Nestvara Heights in Wakad, Pune (1, 2 and 3 BHK) and Nestvara Villas in Sarjapur (4 BHK villas).

## What is the price of a 2 BHK flat?
A 2 BHK at Nestvara Greens starts at 78 lakh rupees and at Nestvara Heights at 64 lakh rupees, including car parking.

## What is the price of a 3 BHK flat?
A 3 BHK starts at 1.12 crore rupees at Nestvara Greens and 89 lakh rupees at Nestvara Heights.

## What are the villa prices?
The 4 BHK villas at Nestvara Villas start at 2.4 crore rupees on a 2,400 square foot plot.

## Is a home loan available?
Yes. All projects are approved by SBI, HDFC, ICICI and Axis Bank, and our team helps with the loan paperwork for free.

## When is possession?
Nestvara Heights is ready to move in. Nestvara Greens has possession in March 2027 and Nestvara Villas in December 2027.

## What amenities are there?
Every project has a clubhouse, swimming pool, gym, children's play area, 24 by 7 security and power backup.

## Can I visit the site?
Yes. Site visits run every day from 10 am to 6 pm, with free pickup from the nearest metro station.

## Do you have flats for rent?
Yes, we manage ready 2 BHK rental flats in Wakad from 24,000 rupees a month with a three-month deposit.

## What is the booking amount?
The booking amount is 2 lakh rupees, fully adjustable in the price. You need PAN, Aadhaar and a cheque or UPI payment.`,
  },
  travel: {
    industry: "travel",
    business: "Yatrava Holidays",
    gender: "m",
    bookingFields: [
      { key: "destination", ask: "Where would you like to go?", askHi: "आप कहाँ घूमने जाना चाहते हैं?", label: "Destination" },
      { key: "travel_dates", ask: "When are you planning to travel, and for how many days?", askHi: "आप कब और कितने दिनों के लिए जाना चाहते हैं?", label: "Dates" },
      { key: "travellers", ask: "How many people are travelling?", askHi: "कितने लोग travel करेंगे?", label: "Travellers" },
      TIME,
    ],
    suggestions: ["What does the Goa package include?", "Do you do visas?", "Book a consultation", "Dubai trip kitne ka hai?"],
    faq: `# Yatrava Holidays FAQ

## What does the Goa package cost?
Our 4 nights, 5 days Goa package starts at 18,500 rupees per person with a 4-star resort, breakfast, airport transfers and a North Goa tour.

## What is included in the Kerala package?
The 6 day Kerala package covers Munnar, Thekkady and an Alleppey houseboat night, with hotels, breakfast and a private cab, from 27,900 rupees per person.

## How much is a Dubai trip?
Dubai, 5 nights, starts at 54,000 rupees per person including flights from Delhi or Mumbai, a 4-star hotel, the desert safari and the visa.

## Do you have Bali or Thailand packages?
Yes. Bali 6 nights starts at 62,000 rupees and Thailand (Phuket and Krabi) 5 nights at 48,000 rupees per person, flights included.

## Do you help with visas?
Yes. We handle tourist visas for Dubai, Singapore, Thailand, Schengen countries and the UK. Dubai visas usually take 3 to 4 working days.

## Can I customise a package?
Every package can be changed: hotels, number of nights, activities and flights. A travel expert builds the plan with you on a short call.

## What is your cancellation policy?
Cancel more than 30 days before travel for a full refund minus 2,000 rupees. Within 30 days, airline and hotel charges apply.

## How do I pay?
Pay 25 percent to confirm and the rest 15 days before travel, by UPI, card, net banking or EMI on credit cards.`,
  },
  healthcare: {
    industry: "healthcare",
    business: "Medivana Clinic",
    gender: "f",
    bookingFields: [
      { key: "patient_name", ask: "May I have the patient's full name?", askHi: "मरीज़ का पूरा नाम बताइए।", label: "Patient" },
      { key: "department", ask: "Which doctor or department would you like to see?", askHi: "आपको किस doctor या department में दिखाना है?", label: "Doctor / department" },
      { key: "new_or_returning", ask: "Is this your first visit, or a follow-up?", askHi: "क्या यह पहली visit है या follow-up?", label: "Visit" },
      TIME,
    ],
    suggestions: ["What are the clinic timings?", "Which doctors are available?", "Book an appointment", "Consultation fee kitni hai?"],
    faq: `# Medivana Clinic FAQ

## What are the clinic timings?
Medivana Clinic is open Monday to Saturday from 9 am to 8 pm and on Sunday from 10 am to 1 pm.

## Which doctors are available?
We have Dr. Anjali Rao, general physician, Dr. Vikram Sethi, paediatrician, Dr. Neha Kapoor, dermatologist, and Dr. Arjun Mehta, dentist.

## What is the consultation fee?
A consultation costs 600 rupees. A follow-up within 7 days is free. Dental check-ups are 400 rupees.

## Where is the clinic?
We are on the first floor of Lotus Plaza, MG Road, next to the metro station, with free parking in the basement.

## Do you accept health insurance?
Yes, we accept cashless insurance from Star Health, HDFC Ergo, ICICI Lombard and Niva Bupa for eligible procedures.

## Can I get a blood test at the clinic?
Yes. Our lab is open from 7 am to 11 am for fasting tests, and reports are usually ready the same evening on WhatsApp.

## How do I reschedule my appointment?
Tell me your name and the new day and time you prefer, and I will move the appointment for you.`,
  },
  household: {
    industry: "household",
    business: "Gharsathi Home Services",
    gender: "f",
    bookingFields: [
      { key: "service", ask: "Which service do you need: cleaning, AC repair, plumbing, electrical or pest control?", askHi: "आपको कौन सी service चाहिए: cleaning, AC repair, plumbing, electrical या pest control?", label: "Service" },
      { key: "address_area", ask: "Which area or locality is the home in?", askHi: "घर किस area या locality में है?", label: "Area" },
      TIME,
    ],
    suggestions: ["How much is full home cleaning?", "AC service charges?", "Book a plumber", "Pest control kab ho sakta hai?"],
    faq: `# Gharsathi Home Services FAQ

## How much is a full home deep cleaning?
Deep cleaning starts at 3,499 rupees for a 1 BHK, 4,999 rupees for a 2 BHK and 6,499 rupees for a 3 BHK, done in one day by a team of three.

## What are the AC service charges?
An AC service is 549 rupees per split AC. Gas refilling costs 2,499 rupees, and every repair has a 30 day warranty.

## How much does a plumber or electrician cost?
The visit charge is 199 rupees, adjusted in the bill if you go ahead. Parts are charged at printed price.

## Do you do pest control?
Yes. General pest control is 1,199 rupees for a 2 BHK, and termite treatment starts at 3,999 rupees with a one year warranty.

## Which areas do you serve?
We serve all of Bengaluru, Pune and Hyderabad, and most areas get a technician the same day.

## Are your professionals verified?
Every professional is background-verified, trained and insured, and wears a Gharsathi uniform and ID card.

## What if I am not happy with the service?
Tell us within 48 hours and we redo the job for free, or refund you if we cannot fix it.`,
  },
  field_services: {
    industry: "field_services",
    business: "Fixora Technicians",
    gender: "m",
    bookingFields: [
      { key: "equipment", ask: "Which equipment needs service: solar, inverter, CCTV, lift or something else?", askHi: "किस machine की service चाहिए: solar, inverter, CCTV, lift या कुछ और?", label: "Equipment" },
      { key: "issue", ask: "What is the problem, in a few words?", askHi: "problem क्या है, थोड़े शब्दों में बताइए।", label: "Problem" },
      { key: "site_address", ask: "What is the site address or area?", askHi: "site का address या area बताइए।", label: "Site" },
      TIME,
    ],
    suggestions: ["Do you have an annual maintenance plan?", "How fast can a technician come?", "Book a service visit", "Inverter kharab hai, kab aa sakte ho?"],
    faq: `# Fixora Technicians FAQ

## What do you service?
We install and service solar panels, inverters and batteries, CCTV cameras, water purifiers, lifts and diesel generators for homes, shops and offices.

## How fast can a technician come?
For breakdowns in the city we reach within 4 hours. Planned service visits are booked in a two-hour slot of your choice.

## What is the visit charge?
A service visit is 399 rupees for homes and 799 rupees for commercial sites. The charge is waived if you are on an annual maintenance plan.

## Do you have an annual maintenance plan?
Yes. The AMC costs 2,999 rupees a year for home equipment and includes four preventive visits, free breakdown visits and 10 percent off parts.

## Is there a warranty on repairs?
All repairs carry a 90 day warranty on labour and the manufacturer's warranty on parts.

## Do you clean solar panels?
Yes. Solar panel cleaning is 25 rupees per panel, minimum 10 panels, and we send a performance check report after the visit.`,
  },
  marketing: {
    industry: "marketing",
    business: "Brandkite Digital",
    gender: "f",
    bookingFields: [
      { key: "company", ask: "What is your business, and which city are you in?", askHi: "आपका business क्या है और आप किस शहर में हैं?", label: "Business" },
      { key: "goal", ask: "What would you like to grow: leads, sales, followers or website traffic?", askHi: "आप क्या बढ़ाना चाहते हैं: leads, sales, followers या website traffic?", label: "Goal" },
      { key: "monthly_budget", ask: "Roughly what monthly marketing budget do you have?", askHi: "आपका monthly marketing budget लगभग कितना है?", label: "Budget" },
      TIME,
    ],
    suggestions: ["What services do you offer?", "How much do Google Ads cost?", "Book a strategy call", "Instagram marketing ka package?"],
    faq: `# Brandkite Digital FAQ

## What services do you offer?
We run Google and Meta ads, SEO, social media management, websites and landing pages, and WhatsApp marketing for small and mid-size businesses.

## How much do Google Ads cost?
Ads management is 15,000 rupees a month plus your ad spend. We suggest starting with at least 30,000 rupees of ad spend a month.

## What is in the social media package?
The social media package is 22,000 rupees a month for 12 posts, 8 reels, captions, hashtags and a monthly report for Instagram and Facebook.

## How long does SEO take?
SEO usually shows clear results in 3 to 6 months. Plans start at 18,000 rupees a month with a monthly ranking and traffic report.

## Do you build websites?
Yes. A fast, mobile-friendly business website costs from 35,000 rupees and is ready in two to three weeks.

## Is there a contract?
No long contract: plans are month to month after the first three months, and you own all your ad accounts and content.

## Do you work with my industry?
We have grown clinics, real-estate firms, coaching institutes, restaurants and online stores across India.`,
  },
  education: {
    industry: "education",
    business: "Vidyora Academy",
    gender: "f",
    bookingFields: [
      { key: "course", ask: "Which course or exam are you interested in?", askHi: "आप कौन सा course या exam करना चाहते हैं?", label: "Course" },
      { key: "current_level", ask: "Which class or level are you in right now?", askHi: "अभी आप किस class या level में हैं?", label: "Level" },
      { key: "mode", ask: "Would you prefer online or offline classes?", askHi: "आपको online classes चाहिए या offline?", label: "Mode" },
      TIME,
    ],
    suggestions: ["Which courses do you offer?", "What are the fees for JEE?", "Book a demo class", "Weekend batch hai kya?"],
    faq: `# Vidyora Academy FAQ

## Which courses do you offer?
We offer JEE and NEET coaching for classes 11 and 12, spoken English, and a full-stack web development course for beginners.

## What are the fees for JEE coaching?
The two-year JEE programme is 1.4 lakh rupees, payable in four instalments. A one-year crash course is 65,000 rupees.

## What are the fees for NEET coaching?
The two-year NEET programme is 1.3 lakh rupees in four instalments; the one-year programme is 60,000 rupees.

## Do you have online classes?
Yes. Every course runs online with live classes and recordings, and offline at our Pune and Indore centres.

## What are the batch timings?
Weekday batches run 7 to 9 am and 5 to 7 pm, and weekend batches run Saturday and Sunday 10 am to 2 pm.

## How much is the web development course?
The 6-month full-stack web development course is 45,000 rupees and includes a project portfolio and interview preparation.

## Can I attend a demo class?
Yes, demo classes are free every Saturday. I can book one for you now.

## Do you offer scholarships?
Yes, up to 30 percent scholarship based on our free entrance test held every month.`,
  },
};

/** Brand of each example business: invented names, original logos (public/brands/<industry>.svg). */
export type DemoBrand = { tagline: string; color: string; logo: string };

export const DEMO_BRANDS: Record<DemoIndustry, DemoBrand> = {
  real_estate: { tagline: "Homes that grow with you", color: "#0F766E", logo: "/brands/real_estate.svg" },
  travel: { tagline: "Trips planned like a friend would", color: "#0369A1", logo: "/brands/travel.svg" },
  healthcare: { tagline: "Care, close to home", color: "#BE123C", logo: "/brands/healthcare.svg" },
  household: { tagline: "Your home's helping hand", color: "#B45309", logo: "/brands/household.svg" },
  field_services: { tagline: "Fixed right, first visit", color: "#4338CA", logo: "/brands/field_services.svg" },
  marketing: { tagline: "Marketing that lifts your brand", color: "#A21CAF", logo: "/brands/marketing.svg" },
  education: { tagline: "Learning with direction", color: "#1E3A8A", logo: "/brands/education.svg" },
};
