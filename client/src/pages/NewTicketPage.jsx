import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useFlash } from '../components/Flash.jsx';
import TicketForm from '../components/TicketForm.jsx';

export default function NewTicketPage() {
  const navigate = useNavigate();
  const { show } = useFlash();

  async function handleSubmit(values, files) {
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.append(key, String(value));
    for (const file of files) form.append('files', file);
    const ticket = await api.postForm('/tickets', form);
    show(`已建立工單 #${ticket.id}`, 'success');
    navigate(`/tickets/${ticket.id}`);
  }

  return (
    <section>
      <h1>建立工單</h1>
      <TicketForm showFiles submitLabel="建立工單" onSubmit={handleSubmit} onCancel={() => navigate(-1)} />
    </section>
  );
}
