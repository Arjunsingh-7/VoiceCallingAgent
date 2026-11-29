/**
 * Built-in questionnaire templates, one per industry (pure data). The question builder copies a template
 * into the workspace, where it can be edited freely.
 */
import type { FieldDef, ScoringConfig } from "./types";

export type TemplateField = Omit<FieldDef, "id" | "conditions">;
export type QuestionnaireTemplate = { id: string; name: string; industry: string; description: string; fields: TemplateField[]; scoring: ScoringConfig };

let pos = 0;
const f = (key: string, label: string, prompt: string, type: TemplateField["type"], required = false, options: string[] = [], validation: TemplateField["validation"] = {}): TemplateField => ({
  key, label, prompt, type, required, options, validation, position: pos++,
});
const reset = () => {
  pos = 0;
};

function make(id: string, name: string, industry: string, description: string, build: () => TemplateField[], scoring: ScoringConfig): QuestionnaireTemplate {
  reset();
  return { id, name, industry, description, fields: build(), scoring };
}

export const TEMPLATES: QuestionnaireTemplate[] = [
  make("general-enquiry", "General enquiry", "general", "Name, need and a good time to follow up.", () => [
    f("customer_name", "Customer name", "May I know your name?", "short_text", true),
    f("need", "What they need", "How can we help you today?", "long_text", true),
    f("preferred_time", "Preferred time", "When would be a good time for us to call or visit?", "short_text"),
    f("email", "Email", "Could you share your email so we can send the details?", "email"),
  ], { rules: [{ fieldKey: "need", operator: "answered", value: null, points: 20, reason: "Explained what they need" }], thresholds: { hot: 70, warm: 40 } }),

  make("real-estate-buyer", "Property buyer / renter qualification", "real_estate", "Buy / rent / sell, budget, location, property type, timeline and financing.", () => [
    f("intent", "Buy / rent / sell", "Are you looking to buy, rent or sell a property?", "single_choice", true, ["Buy", "Rent", "Sell"]),
    f("budget", "Budget", "What budget do you have in mind?", "number", true, [], { min: 1 }),
    f("location", "Preferred location", "Which area or city are you looking in?", "location", true),
    f("property_type", "Property type", "What kind of property — flat, villa, plot or commercial?", "single_choice", false, ["Flat", "Villa", "Plot", "Commercial"]),
    f("bedrooms", "Bedrooms", "How many bedrooms do you need?", "number", false, [], { min: 1, max: 10 }),
    f("timeline", "Timeline", "When are you planning to move or buy?", "short_text"),
    f("financing", "Financing", "Will you be using a home loan, or paying yourself?", "single_choice", false, ["Home loan", "Self funded", "Already approved"]),
  ], {
    rules: [
      { fieldKey: "timeline", operator: "contains", value: "month", points: 15, reason: "Plans to move within months" },
      { fieldKey: "financing", operator: "equals", value: "Already approved", points: 15, reason: "Loan already approved" },
      { fieldKey: "budget", operator: "gt", value: "5000000", points: 10, reason: "Budget above 50 lakh" },
    ],
    thresholds: { hot: 70, warm: 40 },
  }),

  make("travel-trip", "Trip planning", "travel", "Destination, dates, travellers, budget and trip type.", () => [
    f("destination", "Destination", "Where would you like to travel?", "location", true),
    f("travel_dates", "Travel dates", "When are you planning to travel?", "short_text", true),
    f("travellers", "Travellers", "How many people will be travelling?", "number", true, [], { min: 1, max: 100 }),
    f("budget", "Budget", "What is your budget for the trip?", "number"),
    f("trip_type", "Trip type", "Is this a honeymoon, family, group or business trip?", "single_choice", false, ["Honeymoon", "Family", "Group", "Business", "Adventure"]),
    f("departure_city", "Departing from", "Which city will you start from?", "location"),
  ], { rules: [{ fieldKey: "trip_type", operator: "equals", value: "Honeymoon", points: 10, reason: "Honeymoon trips convert well" }], thresholds: { hot: 70, warm: 40 } }),

  make("clinic-appointment", "Clinic appointment", "healthcare", "Patient, age, department, reason and new/returning.", () => [
    f("patient_name", "Patient name", "May I have the patient's full name?", "short_text", true),
    f("patient_age", "Age", "What is the patient's age?", "number", true, [], { min: 0, max: 120 }),
    f("department", "Doctor / department", "Which doctor or department would you like to see?", "short_text", true),
    f("visit_reason", "Reason for visit", "In a few words, what is the visit for?", "short_text"),
    f("new_or_returning", "New or returning", "Is this your first visit, or a follow-up?", "single_choice", false, ["New", "Returning"]),
    f("preferred_date", "Preferred date", "Which day would suit you?", "date", false, [], { futureOnly: true }),
  ], { rules: [], thresholds: { hot: 60, warm: 30 } }),

  make("home-service", "Home service booking", "household", "Service, problem, area, slot and urgency.", () => [
    f("service", "Service", "Which service do you need — cleaning, plumbing, electrical, AC or pest control?", "single_choice", true, ["Cleaning", "Plumbing", "Electrical", "AC", "Pest control", "Other"]),
    f("problem", "Problem", "What needs to be fixed, in a few words?", "short_text", true),
    f("address_area", "Area / locality", "Which area or locality is the home in?", "location", true),
    f("preferred_slot", "Preferred slot", "Which day and time suit you?", "short_text"),
    f("urgency", "Urgency", "Is it urgent — today, this week, or flexible?", "single_choice", false, ["Today", "This week", "Flexible"]),
  ], { rules: [{ fieldKey: "urgency", operator: "equals", value: "Today", points: 20, reason: "Needs service today" }], thresholds: { hot: 70, warm: 40 } }),

  make("field-service", "Field service visit", "field_services", "Job type, equipment, issue, site and warranty.", () => [
    f("job_type", "Job type", "Is this an installation, maintenance, repair or inspection?", "single_choice", true, ["Installation", "Maintenance", "Repair", "Inspection"]),
    f("equipment", "Equipment / model", "Which product, brand and model is it?", "short_text", true),
    f("issue", "Issue", "What is the problem or requirement?", "short_text", true),
    f("site_address", "Site area", "Where is the site — locality and city?", "location", true),
    f("warranty", "Warranty / AMC", "Is it under warranty or an AMC?", "yes_no"),
    f("preferred_slot", "Preferred slot", "Which day and time window suits you?", "short_text"),
  ], { rules: [{ fieldKey: "warranty", operator: "equals", value: "yes", points: 10, reason: "Covered by warranty / AMC" }], thresholds: { hot: 70, warm: 40 } }),

  make("marketing-discovery", "Marketing discovery", "marketing", "Business, services, goal, budget, timeline and website.", () => [
    f("business_type", "Business / industry", "What does your business do?", "short_text", true),
    f("services", "Services needed", "Which services are you interested in?", "multiple_choice", true, ["SEO", "Ads", "Social media", "Website", "Branding"]),
    f("goal", "Main goal", "What is your main goal — leads, sales, awareness or a launch?", "single_choice", true, ["Leads", "Sales", "Awareness", "Launch"]),
    f("monthly_budget", "Monthly budget", "Roughly what monthly budget do you have?", "number"),
    f("timeline", "Timeline", "When would you like to start?", "short_text"),
    f("website", "Website", "What is your website or social media handle?", "short_text"),
  ], { rules: [{ fieldKey: "monthly_budget", operator: "gt", value: "30000", points: 20, reason: "Monthly budget above ₹30,000" }], thresholds: { hot: 70, warm: 40 } }),

  make("education-admission", "Course enquiry & admission", "education", "Student, course, level, mode, batch, start date and city.", () => [
    f("student_name", "Student name", "May I know the student's name?", "short_text", true),
    f("course", "Course of interest", "Which course or exam are you interested in?", "short_text", true),
    f("current_level", "Class / level", "Which class or level is the student in right now?", "short_text", true),
    f("mode", "Online or offline", "Would you prefer online or offline classes?", "single_choice", false, ["Online", "Offline", "Hybrid"]),
    f("batch_timing", "Preferred batch", "Which batch suits you — morning, evening or weekend?", "single_choice", false, ["Morning", "Evening", "Weekend"]),
    f("start_date", "Start date", "When would you like to start?", "date", false, [], { futureOnly: true }),
    f("guardian_phone", "Parent / guardian phone", "Could you share a parent or guardian's phone number?", "phone"),
  ], { rules: [{ fieldKey: "start_date", operator: "answered", value: null, points: 20, reason: "Has a start date in mind" }], thresholds: { hot: 70, warm: 40 } }),
  make("custom-service", "Custom service enquiry", "custom", "Generic enquiry for any business: need, budget, preferred time, city.", () => [
    f("need", "What they need", "How can we help you today — what service are you looking for?", "long_text", true),
    f("budget", "Budget", "Do you have a budget in mind?", "number"),
    f("city", "City / area", "Which city or area are you in?", "short_text"),
    f("preferred_time", "Preferred time", "When would be a good time for us to follow up or book you in?", "short_text"),
  ], { rules: [{ fieldKey: "preferred_time", operator: "answered", value: null, points: 20, reason: "Gave a preferred time" }], thresholds: { hot: 70, warm: 40 } }),
];
