import Header from "@/components/Header";
import Footer from "@/components/Footer";

const DeleteAccount = () => (
  <div className="min-h-screen bg-gray-50">
    <Header />
    <main className="max-w-3xl mx-auto px-4 py-12">
      <article className="bg-white rounded-lg shadow p-6 space-y-5">
        <h1 className="text-3xl font-bold">Delete your GadgetGenie account</h1>
        <p>To request deletion of your GadgetGenie shopping account and associated personal data, email our privacy team from the email address registered to your account.</p>
        <p><a className="text-blue-700 underline font-semibold" href="mailto:privacy@gadgetgenie.org?subject=GadgetGenie%20account%20deletion%20request">Email a deletion request</a></p>
        <p>Include your registered email address and state that you want your account deleted. We may ask you to verify ownership. Never send your password.</p>
        <h2 className="text-xl font-semibold">What happens to your data</h2>
        <p>After verifying your request, we will arrange deletion of your account and associated profile information, saved addresses and other account data. Records needed for completed orders, fraud prevention or legal and accounting obligations may be retained for as long as those obligations require.</p>
        <p>For questions or to request deletion of specific personal data, contact <a className="text-blue-700 underline" href="mailto:privacy@gadgetgenie.org">privacy@gadgetgenie.org</a>.</p>
      </article>
    </main>
    <Footer />
  </div>
);

export default DeleteAccount;
