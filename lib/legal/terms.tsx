import Link from 'next/link'

export const TERMS_DATE = 'December 21, 2026'

const linkClass = 'text-primary underline underline-offset-2 hover:opacity-80'

export const TERMS_SECTIONS = [
  {
    id: 'acceptance',
    title: '1. Agreeing to these terms',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <p>
          OneCart360 (&quot;OneCart360&quot;, &quot;we&quot;, &quot;us&quot;) runs the OneCart360
          website and app (&quot;the Service&quot;). By creating an account or using the Service,
          you agree to these Terms &amp; Conditions (&quot;Terms&quot;) and to our{' '}
          <Link href="/privacy-policy" className={linkClass}>
            Privacy Policy
          </Link>
          . If you do not agree, please do not use the Service.
        </p>
        <p>
          If you use the Service as a store, section 7 also applies to you.
        </p>
      </div>
    ),
  },
  {
    id: 'what-it-is',
    title: '2. What OneCart360 is, and is not',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <p>
          OneCart360 helps a family keep one shared list of what they have at home, see what is low,
          build a shopping cart, and send that cart to stores they choose.
        </p>
        <p>
          <span className="font-medium text-foreground">OneCart360 does not sell any products.</span>{' '}
          We are not a shop, a delivery service or a payment service. When you order from a store
          through OneCart360, your order, the price, the payment, the delivery and any return or
          refund are between you and that store. The store is responsible for the products it
          supplies, including their quality, safety, weight and expiry dates.
        </p>
      </div>
    ),
  },
  {
    id: 'accounts',
    title: '3. Your account',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <ul className="list-disc list-inside space-y-1">
          <li>You must be 18 or older to create an account.</li>
          <li>Give a true name, mobile number and email, and keep them up to date.</li>
          <li>Keep your password private. You are responsible for what happens in your account.</li>
          <li>Tell us straight away at support@onecart360.com if you think someone else is using it.</li>
          <li>Each person should have their own account; please do not share logins.</li>
        </ul>
        <p>
          We may suspend or close an account that breaks these Terms, gives false details or puts
          other users or stores at risk.
        </p>
      </div>
    ),
  },
  {
    id: 'homes',
    title: '4. Homes and family members',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <ul className="list-disc list-inside space-y-1">
          <li>
            The person who creates a home is its owner. The owner can invite members, remove them,
            and choose who may place orders. Ownership can be handed to another member.
          </li>
          <li>
            Everyone in a home can see and change the home&apos;s items, cart and activity. Only add
            people you trust.
          </li>
          <li>
            Only invite people who have agreed to join. A child under 18 may only use a home with a
            parent or guardian who is a member of that home and takes responsibility for their use.
          </li>
          <li>
            A member who is allowed to place orders can send the home&apos;s cart to a store on the
            home&apos;s behalf.
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'orders',
    title: '5. Ordering from stores',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <ul className="list-disc list-inside space-y-1">
          <li>
            You choose which stores get your cart. A store replies with what it has and its prices.
            Nothing is ordered until you approve a reply.
          </li>
          <li>
            When you approve, you are placing an order directly with that store. You pay the store,
            in the way you agree with it.
          </li>
          <li>
            Check the items, amounts and prices before you approve. Problems with an order, its
            delivery, a refund or a return should be raised with the store first. We can help pass
            messages on, but we cannot promise an outcome.
          </li>
          <li>
            We check stores before they can join, but we do not guarantee any store, its products
            or its service.
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'features',
    title: '6. Bill scan, product photos and suggestions',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <ul className="list-disc list-inside space-y-1">
          <li>
            <span className="font-medium text-foreground">Bill scan</span> uses an AI model to read
            your bill photo. It can make mistakes, so please check the items it finds before you
            save them. We do not keep the bill photo.
          </li>
          <li>
            <span className="font-medium text-foreground">OneCart picks, photos and brands</span>{' '}
            are there to help you pick items quickly. Photos are illustrations, not the exact pack
            you will get, and brand names belong to their owners.
          </li>
          <li>
            <span className="font-medium text-foreground">Reminders</span> (low stock, regulars,
            expiry and payment reminders) are a help, not a guarantee. Please do not rely on them
            for anything important, such as medicines.
          </li>
          <li>
            If you agree to help OneCart grow, the names of items your home adds may be used,
            without saying which home added them, to improve OneCart picks. See the Privacy Policy
            for details.
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'stores',
    title: '7. If you use OneCart360 as a store',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <ul className="list-disc list-inside space-y-1">
          <li>
            Store accounts need our approval before they go live. The details you give us about
            your store must be true and up to date.
          </li>
          <li>
            You are the seller. You are responsible for your prices, stock, products, bills, taxes,
            licences (such as food safety registration), delivery and refunds.
          </li>
          <li>
            Only quote what you can supply, at the price you quote. Use the family&apos;s details
            only to handle their order, and do not send them marketing they have not asked for.
          </li>
          <li>
            Any fees between a store and OneCart360 are agreed separately with the store.
          </li>
          <li>
            We may pause or remove a store that gets repeated complaints or breaks these Terms.
          </li>
        </ul>
      </div>
    ),
  },
  {
    id: 'fair-use',
    title: '8. Things you must not do',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <ul className="list-disc list-inside space-y-1">
          <li>Break the law, or use the Service to cheat, harass or harm anyone</li>
          <li>Try to get into accounts, homes or systems that are not yours</li>
          <li>Upload viruses or harmful code, or overload or disrupt the Service</li>
          <li>Copy, scrape or resell the Service, OneCart picks or other users&apos; data</li>
          <li>Pretend to be someone else, or a store you do not run</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'price',
    title: '9. Price',
    content: (
      <p className="text-muted-foreground">
        OneCart360 is free for families today. If we ever introduce paid features, we will tell you
        the price first and you will only pay if you choose to. Stores set their own prices for the
        products they sell.
      </p>
    ),
  },
  {
    id: 'content',
    title: '10. Your content and ours',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <p>
          What you add, such as your items, photos, notes and lists, stays yours. You let us store
          and use it only to run the Service for you and your home, as described in the Privacy
          Policy.
        </p>
        <p>
          The Service itself, including its design, software, name and logo, belongs to
          OneCart360. You may use it for your home, but you may not copy or resell it.
        </p>
      </div>
    ),
  },
  {
    id: 'availability',
    title: '11. Availability and changes',
    content: (
      <p className="text-muted-foreground">
        We work to keep the Service running and your data safe, but it may sometimes be slow,
        unavailable or have mistakes. We may add, change or remove features. Where a change
        matters to you, we will let you know in the app or by email.
      </p>
    ),
  },
  {
    id: 'liability',
    title: '12. Limits of our responsibility',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <p>As far as the law allows:</p>
        <ul className="list-disc list-inside space-y-1">
          <li>
            We are not responsible for products, prices, payments, deliveries or refunds between you
            and a store.
          </li>
          <li>
            We are not responsible for losses caused by wrong information that you, a member of your
            home, a store or a bill scan entered.
          </li>
          <li>
            We are not responsible for indirect losses, such as lost profit or lost time.
          </li>
          <li>
            Our total responsibility to you for any claim is limited to the amount you paid
            OneCart360 in the 12 months before the claim, or ₹1,000, whichever is higher.
          </li>
        </ul>
        <p>Nothing in these Terms takes away rights you have under Indian consumer law.</p>
      </div>
    ),
  },
  {
    id: 'closing',
    title: '13. Closing your account',
    content: (
      <div className="space-y-3 text-muted-foreground">
        <p>
          You can delete your account at any time from your profile in the app. We keep it for 30
          days in case you change your mind, and you can restore it by logging in during that time.
          After 30 days it is deleted, except for records we must keep by law, as set out in the
          Privacy Policy.
        </p>
        <p>
          Homes only you use are deleted with your account. If you own a home that others use,
          make someone else the owner first on the Family page. We may close an account that breaks these Terms; where we can, we will tell you
          why first.
        </p>
      </div>
    ),
  },
  {
    id: 'changes',
    title: '14. Changes to these terms',
    content: (
      <p className="text-muted-foreground">
        We may update these Terms. We will show the new date at the top and, for important changes,
        tell you in the app or by email before they apply. If you keep using the Service after that,
        you accept the new Terms.
      </p>
    ),
  },
  {
    id: 'law',
    title: '15. Law and disputes',
    content: (
      <p className="text-muted-foreground">
        These Terms are governed by the laws of India. Please contact us first so we can try to
        sort out any problem. If we cannot, disputes will be heard by the courts in Bengaluru, Karnataka.
        If any part of these Terms cannot be enforced, the rest still applies.
      </p>
    ),
  },
  {
    id: 'contact',
    title: '16. Contact and grievances',
    content: (
      <div className="text-muted-foreground space-y-2">
        <p>For complaints or grievances about the Service or these Terms, contact our grievance officer:</p>
        <div className="rounded-lg bg-muted/40 border border-border px-4 py-3 space-y-1 text-sm">
          <p>
            <span className="font-medium text-foreground">Grievance officer:</span> Thambi Kirankumar
          </p>
          <p>
            <span className="font-medium text-foreground">Email:</span>{' '}
            <a href="mailto:grievance@onecart360.com" className={linkClass}>
              grievance@onecart360.com
            </a>
          </p>
          <p>
            <span className="font-medium text-foreground">Run by:</span> Thambi Kirankumar, trading as OneCart360, Bengaluru, Karnataka, India
          </p>
        </div>
        <p className="text-xs">
          We acknowledge every complaint within 24 hours and resolve it within 15 days. For general questions, write to support@onecart360.com.
        </p>
      </div>
    ),
  },
]
