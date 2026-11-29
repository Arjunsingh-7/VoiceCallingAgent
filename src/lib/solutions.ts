import type { IndustryId } from "./industries";

/**
 * Public industry pages (/solutions/<slug>). Each one targets its own search intent with unique copy,
 * keywords and FAQs (no duplicate content across pages). Pure data, used by the pages, sitemap and llms.txt.
 */
export type Solution = {
  industry: Exclude<IndustryId, "general">;
  slug: string;
  nav: string;
  /** "Create my … agent" */
  agentLabel: string;
  title: string;
  description: string;
  keywords: string[];
  h1: string;
  intro: string;
  pains: string[];
  outcomes: { title: string; body: string }[];
  conversation: { who: "caller" | "agent"; text: string }[];
  faqs: [string, string][];
};

export const SOLUTIONS: Solution[] = [
  {
    industry: "real_estate",
    slug: "real-estate-ai-voice-agent",
    nav: "Real estate",
    agentLabel: "real-estate",
    title: "AI Voice Agent for Real Estate: Qualify Buyers & Book Site Visits",
    description: "An AI phone agent for brokers and developers that answers listing enquiries, qualifies budget and timeline, and books site visits day and night.",
    keywords: ["real estate AI voice agent", "property enquiry answering", "site visit booking bot", "AI lead qualification for brokers"],
    h1: "The real-estate phone agent that qualifies every enquiry and books the site visit",
    intro: "Property enquiries arrive at all hours, often from portals and ads at the same moment. The MultiVoice real-estate agent answers each call, finds out what the caller wants to buy or rent, and puts a confirmed site visit on your team's calendar.",
    pains: ["Portal leads go cold while agents are on other visits", "Weekend and late-night callers reach voicemail", "Agents spend hours on unqualified tyre-kickers"],
    outcomes: [
      { title: "Qualification on the first call", body: "Budget, preferred location, property type, size, timeline and financing are asked naturally and saved on the contact." },
      { title: "Listing answers from your brochure", body: "Upload project brochures, price sheets and amenity lists; the agent quotes them instead of guessing." },
      { title: "Site visits on the board", body: "The caller picks a slot, the agent repeats it back and the visit appears under Appointments." },
    ],
    conversation: [
      { who: "caller", text: "I saw your 3 BHK project in Baner. What's the starting price?" },
      { who: "agent", text: "The 3 BHK homes start at 1.45 crore. May I ask your budget range and when you plan to move?" },
      { who: "caller", text: "Around 1.5, within six months. Can I see it this Sunday?" },
      { who: "agent", text: "Sunday at 11 am is free. I've booked your site visit and an agent will call you a day before." },
    ],
    faqs: [
      ["Can the agent handle both buyers and renters?", "Yes. It asks whether the caller wants to buy, rent or sell, and follows a different set of questions for each."],
      ["Will it quote prices that are not in my brochure?", "No. Prices, possession dates and approvals come only from your uploaded documents; anything else becomes a follow-up for your team."],
      ["Can it call back portal leads automatically?", "Yes. Import leads with consent and the dialer calls them within your calling hours, with retries for missed calls."],
    ],
  },
  {
    industry: "travel",
    slug: "travel-agency-ai-voice-agent",
    nav: "Travel",
    agentLabel: "travel",
    title: "AI Voice Agent for Travel Agencies: Enquiries & Consultations",
    description: "A phone agent for travel agencies that captures destination, dates, travellers and budget, explains packages and books a consultation with your travel expert.",
    keywords: ["travel agency AI phone agent", "holiday package enquiry bot", "AI travel consultation booking", "tour operator call automation"],
    h1: "Turn every holiday enquiry into a planned consultation",
    intro: "Travellers call while they are still dreaming, comparing three agencies at once. The MultiVoice travel agent responds instantly, captures the trip in detail and books a consultation before the caller moves on.",
    pains: ["Seasonal call spikes leave enquiries unanswered", "Experts waste time collecting basic trip details", "Package questions repeat all day"],
    outcomes: [
      { title: "A complete trip brief", body: "Destination, travel dates, number of travellers, budget, trip style and departure city are saved before a human picks up." },
      { title: "Package questions answered", body: "Inclusions, visa assistance and cancellation rules come from your own package sheets." },
      { title: "Consultations booked", body: "Callers choose a slot with a travel expert, who starts the call already knowing the plan." },
    ],
    conversation: [
      { who: "caller", text: "We are a family of four looking at Bali in December." },
      { who: "agent", text: "Lovely. How many nights are you thinking of, and roughly what budget per person?" },
      { who: "caller", text: "Six nights, about seventy thousand each." },
      { who: "agent", text: "Our Bali family package fits that. Shall I book a call with our travel expert tomorrow at 6 pm?" },
    ],
    faqs: [
      ["Does it confirm flight prices?", "No. Fares and availability change by the minute, so the agent records the request and your expert confirms the quote."],
      ["Will it take passport or card details?", "Never. Payment and document details stay with your human team."],
      ["Can it speak Hindi with callers?", "Yes. In English + Hindi mode it follows the caller's language, including mixed Hinglish."],
    ],
  },
  {
    industry: "healthcare",
    slug: "doctor-appointment-ai-receptionist",
    nav: "Clinics",
    agentLabel: "clinic",
    title: "AI Receptionist for Doctors & Clinics: Appointment Booking",
    description: "A clinic phone receptionist that books, reschedules and confirms doctor appointments, answers timing and fee questions and routes emergencies safely.",
    keywords: ["doctor appointment AI receptionist", "clinic phone answering AI", "medical appointment booking bot", "dental clinic call automation"],
    h1: "A calm clinic receptionist that books appointments and puts patient safety first",
    intro: "Front desks juggle walk-ins, phones and billing at the same time. The MultiVoice clinic agent handles routine booking calls, answers questions about timings and fees, and steps aside the moment a call sounds urgent.",
    pains: ["Phones ring unanswered during OPD rush hours", "Patients cannot book after the clinic closes", "Reschedules and confirmations eat staff time"],
    outcomes: [
      { title: "Emergency check first", body: "Symptoms such as chest pain or breathing difficulty trigger an instruction to call the emergency number immediately." },
      { title: "The right doctor and slot", body: "Patient name, age, department and a short reason for the visit are recorded for scheduling only." },
      { title: "No medical advice", body: "The agent never diagnoses or suggests medicines; clinical questions go to a doctor." },
    ],
    conversation: [
      { who: "caller", text: "I need to see a skin specialist this week." },
      { who: "agent", text: "Dr. Mehta sees skin patients on Wednesday and Friday evenings. May I have the patient's name and age?" },
      { who: "caller", text: "Neha Joshi, 29. Friday works." },
      { who: "agent", text: "Booked for Friday at 6:30 pm with Dr. Mehta. Please bring any previous prescriptions." },
    ],
    faqs: [
      ["What happens if a caller describes an emergency?", "The agent tells them to call the local emergency number or go to the nearest emergency room straight away and ends the call."],
      ["Does it store medical histories?", "No. It records only what is needed to book: name, age, department and a few words on the reason for the visit."],
      ["Can it confirm tomorrow's appointments?", "Yes. Outbound reminder calls can confirm or reschedule, with consent from the patient."],
    ],
  },
  {
    industry: "household",
    slug: "household-services-booking-ai",
    nav: "Home services",
    agentLabel: "home-services",
    title: "AI Booking Agent for Home Services: Cleaning, Plumbing, Repairs",
    description: "A phone agent for home-service firms: it understands the job, checks the area, explains visit charges and books cleaning, plumbing or repair visits.",
    keywords: ["home services AI booking agent", "plumber call answering AI", "cleaning service booking bot", "pest control appointment AI"],
    h1: "Book every home-service job, even when your team is on site",
    intro: "Home-service customers call when something has broken, and they book whoever answers first. The MultiVoice household agent picks up instantly, understands the problem and locks in a visit slot.",
    pains: ["Technicians cannot answer calls while working", "Urgent jobs go to whichever competitor picks up", "Address and slot details get lost in notes"],
    outcomes: [
      { title: "Job understood", body: "Service type, the problem in the customer's words, locality and urgency are captured in a structured form." },
      { title: "Clear charges", body: "Visit and inspection fees are explained from your price list, with the final quote left to the technician." },
      { title: "Safety first", body: "Gas leaks, sparks or flooding trigger safety advice and a prompt to call emergency services." },
    ],
    conversation: [
      { who: "caller", text: "My kitchen sink is leaking badly." },
      { who: "agent", text: "Sorry to hear that. Which area are you in, and is water spreading on the floor right now?" },
      { who: "caller", text: "Andheri West. It's dripping, not flooding." },
      { who: "agent", text: "A plumber can come today between 4 and 6 pm. The visit charge is 199 rupees, adjusted in the bill. Shall I book it?" },
    ],
    faqs: [
      ["Can it handle several service types?", "Yes. Cleaning, plumbing, electrical, appliance repair, painting and pest control can all be listed in your knowledge base."],
      ["Does it give final prices?", "It shares your published visit charges; the technician confirms the final price after inspection."],
      ["What about areas you don't serve?", "The agent checks your coverage list and politely explains when a locality is outside it."],
    ],
  },
  {
    industry: "field_services",
    slug: "field-service-booking-ai-agent",
    nav: "Field services",
    agentLabel: "field-service",
    title: "AI Agent for Field Service Booking: Installs, Repairs, AMC",
    description: "A dispatcher-style phone agent that books installation, maintenance and repair jobs, records equipment and warranty details and keeps customers updated.",
    keywords: ["field service booking AI", "technician dispatch phone agent", "AMC service call automation", "installation appointment bot"],
    h1: "A dispatcher on every line, booking technicians with the details they need",
    intro: "A wasted truck roll costs more than a call. The MultiVoice field-service agent gathers equipment, fault and warranty information up front, so each technician arrives with the right parts and context.",
    pains: ["Jobs booked without model numbers or site access details", "Customers call repeatedly asking for job status", "Warranty and paid visits get mixed up"],
    outcomes: [
      { title: "Complete job tickets", body: "Job type, equipment and model, fault description, site area and warranty or AMC status are recorded on every booking." },
      { title: "Slots, not promises", body: "The agent books a time window and explains that the technician calls before arriving." },
      { title: "Status questions handled", body: "Questions about an existing job become a follow-up for dispatch with the job reference attached." },
    ],
    conversation: [
      { who: "caller", text: "Our office AC is not cooling. It's under AMC." },
      { who: "agent", text: "I'll book a service visit. Could you tell me the brand, the model if you have it, and the AMC number?" },
      { who: "caller", text: "Daikin split, AMC 4471." },
      { who: "agent", text: "Thank you. A technician will visit tomorrow between 10 am and 1 pm and call you before arriving." },
    ],
    faqs: [
      ["Can it check whether a product is under warranty?", "It records what the customer says and the AMC or invoice number; your team verifies it against your records."],
      ["Does it work for installations as well as repairs?", "Yes. Installation, maintenance, inspection and repair jobs follow the same booking flow."],
      ["Can we route urgent breakdowns differently?", "Add your priority rules to the agent's instructions, or set a hand-over number for live transfer."],
    ],
  },
  {
    industry: "marketing",
    slug: "marketing-agency-ai-voice-agent",
    nav: "Agencies",
    agentLabel: "agency",
    title: "AI Voice Agent for Marketing Agencies: Qualify & Book Calls",
    description: "A phone agent for marketing agencies that qualifies inbound prospects by goal, services and budget and books discovery calls with your strategists.",
    keywords: ["marketing agency AI receptionist", "agency lead qualification bot", "discovery call booking AI", "digital agency inbound call agent"],
    h1: "Qualify every prospect before your strategist gets on the call",
    intro: "Agency inboxes and phones fill with enquiries of every size. The MultiVoice agency agent asks the qualifying questions your sales team would, and books discovery calls only with prospects who fit.",
    pains: ["Strategists spend discovery calls on unqualified leads", "Ad-driven enquiries peak outside office hours", "Lead details are scattered across forms and calls"],
    outcomes: [
      { title: "Fit checked early", body: "Business type, services needed, main goal, monthly budget, timeline and website are captured on the contact." },
      { title: "Services explained", body: "Packages and short case studies come from your own documents, never invented results." },
      { title: "Discovery calls booked", body: "Qualified prospects pick a slot with a strategist; others receive a polite follow-up." },
    ],
    conversation: [
      { who: "caller", text: "We run a D2C skincare brand and want help with Meta ads." },
      { who: "agent", text: "Great. What is your main goal right now, and roughly what monthly ad budget are you planning?" },
      { who: "caller", text: "More sales, around three lakh a month." },
      { who: "agent", text: "That fits our performance package. Shall I book a 30-minute discovery call with a strategist on Thursday?" },
    ],
    faqs: [
      ["Will it promise results to prospects?", "No. The agent never guarantees rankings, leads or return on ad spend."],
      ["Can it follow up with leads from our forms?", "Yes. Import them with consent and the dialer calls them during your calling hours."],
      ["Does it work for SEO, ads and web projects alike?", "Yes. List your services in the knowledge base and the agent adapts its questions."],
    ],
  },
];

export const solutionBySlug = (slug: string) => SOLUTIONS.find((s) => s.slug === slug) ?? null;
