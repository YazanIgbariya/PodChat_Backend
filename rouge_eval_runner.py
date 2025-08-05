import sys
import json
from rouge_score import rouge_scorer

def main():
    input_data = sys.stdin.read()

    try:
        data = json.loads(input_data)
        reference = data["reference"]
        generated = data["generated"]
    except Exception as e:
        print(json.dumps({"error": "Invalid input"}))
        return

    scorer = rouge_scorer.RougeScorer(["rouge1", "rouge2", "rougeL"], use_stemmer=True)
    scores = scorer.score(reference, generated)

    result = {
        "rouge1": scores["rouge1"].fmeasure,
        "rouge2": scores["rouge2"].fmeasure,
        "rougeL": scores["rougeL"].fmeasure,
    }

    print(json.dumps(result))

if __name__ == "__main__":
    main()
