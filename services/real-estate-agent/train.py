"""
Train a fast multi-industry Intent Classifier (TF-IDF + LogisticRegression) across all 6 calling agents
and export a JSONL fine-tuning dataset for custom LLM training.

Run:
    python train.py
"""
from __future__ import annotations

import json
from pathlib import Path
import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "intent_model.joblib"
JSONL_PATH = BASE_DIR / "finetune_dataset.jsonl"

TRAINING_DATA: list[tuple[str, str]] = [
    # REAL_ESTATE
    ("I am looking for a 2BHK or 3BHK flat to buy", "REAL_ESTATE"),
    ("What is the carpet area and price per sqft?", "REAL_ESTATE"),
    ("Can I schedule a site visit for this weekend?", "REAL_ESTATE"),
    ("Mujhe ek 3BHK apartment dekhna hai budget 80 lakh hai", "REAL_ESTATE"),
    ("Do you help with home loan and RERA registration?", "REAL_ESTATE"),
    ("Is commercial office space available for rent?", "REAL_ESTATE"),
    ("Ghar kharidna hai locality aur price bataye", "REAL_ESTATE"),
    ("Villa ka rate kya hai aur down payment kitni hogi?", "REAL_ESTATE"),

    # TRAVEL
    ("I want to book a family holiday package to Bali", "TRAVEL"),
    ("Can you plan a 5 day honeymoon itinerary with flights and hotels?", "TRAVEL"),
    ("How much does a Dubai tour package cost for 4 adults?", "TRAVEL"),
    ("Mujhe Goa trip ke liye hotel aur flight booking karni hai", "TRAVEL"),
    ("Do you provide Schengen tourist visa assistance?", "TRAVEL"),
    ("Flight ticket cancel ya reschedule karwani hai", "TRAVEL"),
    ("Kashmir tour package kitne ka padega?", "TRAVEL"),
    ("Need airport transfer and 4 star resort booking", "TRAVEL"),

    # DOCTOR
    ("I want to book a doctor appointment for tomorrow morning", "DOCTOR"),
    ("What are the clinic consultation hours?", "DOCTOR"),
    ("Is the cardiologist available today evening?", "DOCTOR"),
    ("Mujhe skin doctor se consultation book karni hai", "DOCTOR"),
    ("Need to reschedule my dental checkup slot", "DOCTOR"),
    ("Patient ko tez bukhar hai emergency timing kya hai?", "DOCTOR"),
    ("Should I bring previous lab reports and prescriptions?", "DOCTOR"),
    ("Doctor ki fees kitni hai aur slot kab khali hai?", "DOCTOR"),

    # HOUSEHOLD
    ("My AC is not cooling, need AC repair technician today", "HOUSEHOLD"),
    ("There is a water pipe leak in the kitchen, need a plumber", "HOUSEHOLD"),
    ("Looking for deep home cleaning service this Sunday", "HOUSEHOLD"),
    ("Ghar ka fridge aur washing machine repair karwana hai", "HOUSEHOLD"),
    ("Need an electrician for inverter and wiring check", "HOUSEHOLD"),
    ("Carpenter chahiye darwaza theek karne ke liye", "HOUSEHOLD"),
    ("AC gas refill aur servicing ka charge kya hai?", "HOUSEHOLD"),
    ("Home appliance repair warranty kitne din ki hoti hai?", "HOUSEHOLD"),

    # FIELD_SERVICE
    ("We need an on-site field engineer for generator maintenance", "FIELD_SERVICE"),
    ("Our office server UPS is down, dispatch a technician urgently", "FIELD_SERVICE"),
    ("Do you provide Annual Maintenance Contract AMC for elevators?", "FIELD_SERVICE"),
    ("Factory machine breakdown ho gayi hai engineer bhej dijiye", "FIELD_SERVICE"),
    ("Schedule quarterly preventive inspection at our warehouse", "FIELD_SERVICE"),
    ("Solar inverter site inspection aur AMC quote chahiye", "FIELD_SERVICE"),
    ("What is the SLA dispatch time for field service calls?", "FIELD_SERVICE"),
    ("Equipment installation ke liye field technician slot book karein", "FIELD_SERVICE"),

    # MARKETING
    ("We want to run Google Ads and Meta Ads to get more leads", "MARKETING"),
    ("How much is your monthly SEO and social media retainer?", "MARKETING"),
    ("I want to book a discovery call to grow our D2C brand", "MARKETING"),
    ("Hamare business ke liye digital marketing aur leads chahiye", "MARKETING"),
    ("Can you manage Instagram reels and performance marketing?", "MARKETING"),
    ("Website conversion rate aur ROI improve karwana hai", "MARKETING"),
    ("Marketing agency charges kya hain monthly package ke?", "MARKETING"),
    ("Book a 15 minute strategy call with your growth team", "MARKETING"),
]


def train_and_save(extra_samples: list[tuple[str, str]] | None = None) -> dict:
    samples = list(TRAINING_DATA) + (extra_samples or [])
    texts = [t for t, _ in samples]
    labels = [l for _, l in samples]

    pipeline = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), lowercase=True, sublinear_tf=True)),
        ("clf", LogisticRegression(max_iter=1000, C=2.0)),
    ])
    pipeline.fit(texts, labels)
    joblib.dump(pipeline, MODEL_PATH)

    # Export OpenAI / LoRA fine-tuning dataset (JSONL)
    with JSONL_PATH.open("w", encoding="utf-8") as f:
        for text, label in samples:
            row = {
                "messages": [
                    {"role": "system", "content": f"You are a specialized {label} AI voice assistant. Reply concisely and helpfully."},
                    {"role": "user", "content": text},
                    {"role": "assistant", "content": f"[{label}] I would be happy to help you with that. Could you share a few details so I can book the next step?"},
                ]
            }
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    return {
        "ok": True,
        "samples": len(samples),
        "classes": sorted(set(labels)),
        "model_path": str(MODEL_PATH),
        "jsonl_path": str(JSONL_PATH),
    }


if __name__ == "__main__":
    info = train_and_save()
    print("Training complete:", json.dumps(info, indent=2))
