import { useState } from 'react';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { Field } from '../auth/AuthLayout.jsx';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export default function CaptainOnboardForm({ onDone }) {
  const [form, setForm] = useState({ vehicleNumber: '', vehicleModel: '', vehicleColour: '' });
  const [licence, setLicence] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  function validate() {
    const found = {};
    if (form.vehicleNumber.trim().length < 4) found.vehicleNumber = 'Enter the vehicle number';
    if (form.vehicleModel.trim().length < 2) found.vehicleModel = 'Enter the bike model';
    if (form.vehicleColour.trim().length < 2) found.vehicleColour = 'Enter the bike colour';
    if (!licence) found.licence = 'Upload your driving licence';
    else if (licence.size > MAX_FILE_BYTES) found.licence = 'File must be under 2 MB';
    return found;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    // Files go as multipart/form-data, not JSON.
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, value));
    body.append('licence', licence);

    setSubmitting(true);
    try {
      const { data } = await api.post('/captains/onboard', body);
      toast.success('Submitted! Waiting for admin approval.');
      onDone(data.data);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="p-4">
      <h2 className="mb-1 text-xl font-bold">Vehicle details</h2>
      <p className="mb-4 text-sm text-gray-600">
        An admin will approve your account before you can go online.
      </p>
      <Field
        label="Vehicle number"
        name="vehicleNumber"
        value={form.vehicleNumber}
        onChange={update}
        error={errors.vehicleNumber}
      />
      <Field
        label="Bike model"
        name="vehicleModel"
        value={form.vehicleModel}
        onChange={update}
        error={errors.vehicleModel}
      />
      <Field
        label="Bike colour"
        name="vehicleColour"
        value={form.vehicleColour}
        onChange={update}
        error={errors.vehicleColour}
      />
      <div className="mb-4">
        <label className="mb-1 block text-sm font-medium">Driving licence (JPG, PNG or PDF)</label>
        <input
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          onChange={(event) => setLicence(event.target.files[0] || null)}
          className="w-full text-sm"
        />
        {errors.licence && <p className="mt-1 text-sm text-danger">{errors.licence}</p>}
      </div>
      <button
        disabled={submitting}
        className="w-full rounded-xl bg-brand py-3 text-lg font-bold disabled:opacity-60"
      >
        {submitting ? 'Submitting…' : 'Submit for approval'}
      </button>
    </form>
  );
}
