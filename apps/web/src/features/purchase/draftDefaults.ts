import type {
  CreditOptionDraft,
  Step1Draft,
  Step2Draft,
  Step3Draft,
} from "../../lib/validation";

export function createEmptyStep1Draft(): Step1Draft {
  return {
    text: "",
    referenceUrl: "",
    images: [],
    primaryGoal: "",
    usageFrequency: "",
    urgency: "",
    hasExistingAlternative: "unknown",
    followUpAnswers: {},
  };
}

export function createEmptyStep2Draft(): Step2Draft {
  return {
    productName: "",
    variant: "",
    priceText: "",
    isPriceConfirmed: false,
    includesShippingAndDiscounts: true,
  };
}

export function createDefaultCreditDraft(
  planCode: "pay_later_1" | "installments_3" | "installments_6",
  termMonths: 1 | 3 | 6
): CreditOptionDraft {
  return {
    planCode,
    termMonths,
    applicability: "applicable",
    firstDueDate: "",
    dueAnchorDayText: "",
    totalFeeText: "",
    feeCollectionMode: "",
    isAssumedTerms: false,
    unsupportedReason: "",
  };
}

export function createDefaultStep3Draft(): Step3Draft {
  return {
    asOfDate: "2027-01-01",
    purchaseDate: "2027-01-01",
    initialBalanceText: "",
    reserveFloorText: "",
    recurringFlows: [],
    oneOffEvents: [],
    existingDebtEvents: [],
    payLater1: createDefaultCreditDraft("pay_later_1", 1),
    installments3: createDefaultCreditDraft("installments_3", 3),
    installments6: createDefaultCreditDraft("installments_6", 6),
  };
}
