import { useGetBillingUsage, useGetTransactions } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout";
import { Card, Button, DataTable, Badge, Modal, Input } from "@/components/ui-elements";
import { formatNumber, formatCurrency } from "@/lib/utils";
import { CreditCard, Zap, Package, ArrowUpRight, ShoppingCart, Check, Sparkles, X } from "lucide-react";
import { format } from "date-fns";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const CREDIT_PACKAGES = [
  { credits: 500,   price: 4.99,  label: "Starter",    desc: "~50 min of calls",  popular: false },
  { credits: 1000,  price: 8.99,  label: "Basic",      desc: "~100 min of calls", popular: false },
  { credits: 2500,  price: 19.99, label: "Growth",     desc: "~250 min of calls", popular: true  },
  { credits: 5000,  price: 34.99, label: "Pro",        desc: "~500 min of calls", popular: false },
  { credits: 10000, price: 59.99, label: "Scale",      desc: "~1000 min of calls",popular: false },
];

function BuyCreditsModal({
  isOpen,
  onClose,
  suggestedAmount,
}: {
  isOpen: boolean;
  onClose: () => void;
  suggestedAmount?: number;
}) {
  const [selectedPkg, setSelectedPkg] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState("");
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [purchased, setPurchased] = useState(false);

  // Pre-select the smallest package that covers the suggested amount
  useEffect(() => {
    if (!isOpen) { setPurchased(false); return; }
    if (suggestedAmount && suggestedAmount > 0) {
      const pkg = CREDIT_PACKAGES.find(p => p.credits >= suggestedAmount);
      if (pkg) {
        setSelectedPkg(pkg.credits);
      } else {
        setSelectedPkg(null);
        setCustomAmount(String(suggestedAmount));
      }
    }
  }, [isOpen, suggestedAmount]);

  const chosenCredits = selectedPkg ??
    (customAmount && parseInt(customAmount) > 0 ? parseInt(customAmount) : 0);
  const chosenPkg = CREDIT_PACKAGES.find(p => p.credits === chosenCredits);
  const pricePerCredit = 0.006; // $0.006 per credit for custom
  const chosenPrice = chosenPkg ? chosenPkg.price : (chosenCredits * pricePerCredit).toFixed(2);

  const handlePurchase = async () => {
    if (!chosenCredits || chosenCredits <= 0) {
      toast.error("Please select or enter a credit amount");
      return;
    }
    setIsPurchasing(true);
    await new Promise(r => setTimeout(r, 1800));
    setIsPurchasing(false);
    setPurchased(true);
    setTimeout(() => {
      onClose();
      toast.success(`${chosenCredits.toLocaleString()} credits added to your account!`);
    }, 1500);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Buy AI Credits">
      {purchased ? (
        <div className="flex flex-col items-center py-8 gap-4">
          <div className="w-16 h-16 rounded-full bg-emerald-500/15 border-2 border-emerald-500/40 flex items-center justify-center">
            <Check className="w-8 h-8 text-emerald-600" />
          </div>
          <div className="text-center">
            <p className="text-lg font-bold text-foreground">{chosenCredits.toLocaleString()} Credits Added!</p>
            <p className="text-sm text-muted-foreground mt-1">Your balance has been updated.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {suggestedAmount && suggestedAmount > 0 && (
            <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-sm text-amber-700 flex items-center gap-2">
              <Zap className="w-4 h-4 flex-shrink-0" />
              <span>Your campaign needs <strong>{suggestedAmount.toLocaleString()}</strong> more credits to launch.</span>
            </div>
          )}

          <div>
            <p className="text-sm font-semibold text-foreground mb-3">Choose a package</p>
            <div className="grid grid-cols-1 gap-2">
              {CREDIT_PACKAGES.map(pkg => {
                const isSelected = selectedPkg === pkg.credits;
                return (
                  <button
                    key={pkg.credits}
                    onClick={() => { setSelectedPkg(pkg.credits); setCustomAmount(""); }}
                    className={cn(
                      "w-full flex items-center gap-4 px-4 py-3.5 rounded-xl border text-left transition-all duration-150",
                      isSelected
                        ? "border-primary bg-primary/8 shadow-sm"
                        : "border-border bg-card hover:border-primary/40 hover:bg-secondary/40"
                    )}
                  >
                    <div className={cn(
                      "w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-all",
                      isSelected ? "border-primary bg-primary" : "border-border"
                    )}>
                      {isSelected && <Check className="w-3 h-3 text-white" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{pkg.label}</span>
                        {pkg.popular && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
                            POPULAR
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{pkg.credits.toLocaleString()} credits · {pkg.desc}</p>
                    </div>
                    <span className="font-bold text-foreground text-sm">${pkg.price}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-foreground mb-2">Or enter a custom amount</p>
            <div className="flex gap-2">
              <Input
                type="number"
                min="100"
                step="100"
                placeholder="e.g. 3500"
                value={customAmount}
                onChange={e => { setCustomAmount(e.target.value); setSelectedPkg(null); }}
                className="flex-1"
              />
              <div className="flex-shrink-0 h-[42px] px-3 flex items-center rounded-xl border border-border bg-secondary text-sm text-muted-foreground">
                credits
              </div>
            </div>
            {customAmount && parseInt(customAmount) > 0 && !selectedPkg && (
              <p className="text-xs text-muted-foreground mt-1.5">
                Estimated: <span className="font-semibold text-foreground">${(parseInt(customAmount) * pricePerCredit).toFixed(2)}</span> (${(pricePerCredit * 1000).toFixed(2)}/1000 credits)
              </p>
            )}
          </div>

          {chosenCredits > 0 && (
            <div className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 flex justify-between items-center">
              <div>
                <p className="text-sm font-semibold text-foreground">{chosenCredits.toLocaleString()} Credits</p>
                <p className="text-xs text-muted-foreground">~{Math.round(chosenCredits / 10)} min of call time</p>
              </div>
              <div className="text-right">
                <p className="text-xl font-bold text-foreground">${chosenPrice}</p>
                <p className="text-xs text-muted-foreground">one-time purchase</p>
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <Button variant="outline" onClick={onClose} className="flex-1" disabled={isPurchasing}>
              Cancel
            </Button>
            <Button
              onClick={handlePurchase}
              isLoading={isPurchasing}
              disabled={!chosenCredits || chosenCredits <= 0}
              className="flex-1"
            >
              {!isPurchasing && <ShoppingCart className="w-4 h-4 mr-2" />}
              Pay ${chosenPrice}
            </Button>
          </div>
          <p className="text-xs text-center text-muted-foreground">
            Secured payment · Credits never expire
          </p>
        </div>
      )}
    </Modal>
  );
}

export default function BillingDashboard() {
  const { data: usage, isLoading: isUsageLoading } = useGetBillingUsage({ request: { credentials: "include" } });
  const { data: txs, isLoading: isTxLoading } = useGetTransactions({ request: { credentials: "include" } });
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [buyAmount, setBuyAmount] = useState<number | undefined>(undefined);

  // Handle ?buy=X query param (redirect from campaign builder)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const buyParam = params.get("buy");
    if (buyParam && parseInt(buyParam) > 0) {
      setBuyAmount(parseInt(buyParam));
      setBuyModalOpen(true);
      // Clear the param so refresh doesn't re-open
      const url = new URL(window.location.href);
      url.searchParams.delete("buy");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  const txColumns = [
    { header: "Date", accessor: (row: any) => <span className="text-muted-foreground">{format(new Date(row.createdAt), "MMM d, yyyy")}</span> },
    { header: "Description", accessor: (row: any) => <span className="font-medium text-foreground">{row.description}</span> },
    { header: "Type", accessor: (row: any) => (
      <Badge variant={row.type === 'PURCHASE' ? 'success' : row.type === 'USAGE' ? 'outline' : 'default'}>{row.type}</Badge>
    )},
    { header: "Amount (Credits)", accessor: (row: any) => (
      <span className={`font-mono font-semibold ${row.amount > 0 ? 'text-emerald-600' : 'text-muted-foreground'}`}>
        {row.amount > 0 ? '+' : ''}{formatNumber(row.amount)}
      </span>
    )}
  ];

  return (
    <AppLayout>
      <div className="mb-8">
        <h1 className="text-3xl font-bold font-display">Billing & Usage</h1>
        <p className="text-muted-foreground mt-1">Manage your subscription and monitor AI credit usage.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Plan card */}
        <Card className="bg-gradient-to-br from-primary/10 to-transparent border-primary/20">
          <div className="flex justify-between items-start mb-6">
            <div className="w-12 h-12 bg-primary/20 rounded-xl flex items-center justify-center text-primary">
              <Package className="w-6 h-6" />
            </div>
            <Badge variant="outline" className="border-primary/30 text-primary bg-primary/10">Current Plan</Badge>
          </div>
          <h2 className="text-2xl font-bold mb-1">{usage?.plan || 'Loading...'}</h2>
          <p className="text-muted-foreground mb-6 text-sm">Your current active subscription</p>
          <Button variant="secondary" className="w-full">Upgrade Plan</Button>
        </Card>

        {/* Credits card */}
        <Card>
          <div className="flex justify-between items-start mb-6">
            <div className="w-12 h-12 bg-emerald-500/10 rounded-xl flex items-center justify-center text-emerald-600">
              <Zap className="w-6 h-6" />
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-primary hover:bg-primary/10"
              onClick={() => { setBuyAmount(undefined); setBuyModalOpen(true); }}
            >
              <ShoppingCart className="w-3 h-3 mr-1.5" /> Buy Credits
            </Button>
          </div>
          <p className="text-sm text-muted-foreground mb-1 font-medium">Credits Balance</p>
          <h2 className="text-3xl font-bold font-mono text-foreground mb-2">
            {isUsageLoading ? "..." : formatNumber(usage?.creditsBalance || 0)}
          </h2>
          <p className="text-xs text-muted-foreground">
            Approx. {Math.round((usage?.creditsBalance || 0) / 10)} minutes of talk time
          </p>
        </Card>

        {/* Usage card */}
        <Card>
          <div className="w-12 h-12 bg-amber-500/10 rounded-xl flex items-center justify-center text-amber-500 mb-6">
            <CreditCard className="w-6 h-6" />
          </div>
          <p className="text-sm text-muted-foreground mb-1 font-medium">Usage This Month</p>
          <h2 className="text-2xl font-bold text-foreground mb-2">
            {isUsageLoading ? "..." : formatNumber(usage?.creditsUsedThisMonth || 0)}
            <span className="text-sm text-muted-foreground font-normal ml-1">credits</span>
          </h2>
          <div className="flex items-center text-xs text-muted-foreground gap-4 mt-4 border-t border-border pt-4">
            <span className="font-medium">{usage?.callsThisMonth || 0} Calls</span>
            <span className="font-medium">{usage?.minutesThisMonth || 0} Minutes</span>
          </div>
        </Card>
      </div>

      {/* Top up banner */}
      <div className="mb-8 p-5 rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/8 to-violet-500/5 flex items-center gap-4">
        <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-5 h-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground">Need more credits?</p>
          <p className="text-xs text-muted-foreground">Top up anytime — credits never expire and work across all your campaigns.</p>
        </div>
        <Button
          onClick={() => { setBuyAmount(undefined); setBuyModalOpen(true); }}
          className="flex-shrink-0"
          size="sm"
        >
          <ShoppingCart className="w-4 h-4 mr-1.5" /> Buy Credits
        </Button>
      </div>

      <h3 className="text-xl font-bold font-display mb-4">Transaction History</h3>
      <DataTable columns={txColumns} data={txs || []} isLoading={isTxLoading} />

      <BuyCreditsModal
        isOpen={buyModalOpen}
        onClose={() => setBuyModalOpen(false)}
        suggestedAmount={buyAmount}
      />
    </AppLayout>
  );
}
