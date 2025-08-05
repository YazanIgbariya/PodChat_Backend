import sys
import json
from intent_classifier import classify_intent

def main():
    input_text = sys.stdin.read().strip()
    if not input_text:
        print(json.dumps({"label": None}))
        return
    label = classify_intent(input_text)
    print(json.dumps({"label": label}))

if __name__ == "__main__":
    main()
