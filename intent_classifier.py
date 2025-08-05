from transformers import AutoTokenizer, AutoModelForSequenceClassification
import torch
import os
import json

MODEL_DIR = os.path.join(os.path.dirname(__file__), "models", "intent-classification-model")

# Load model and tokenizer once
tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR)
model = AutoModelForSequenceClassification.from_pretrained(MODEL_DIR)
model.eval()

id2label = model.config.id2label

def classify_intent(text):
    inputs = tokenizer(text, return_tensors="pt", truncation=True, padding=True)
    with torch.no_grad():
        outputs = model(**inputs)
        predicted_class_id = outputs.logits.argmax().item()
    return id2label[predicted_class_id]
