const date = document.querySelector('.date');
const hours = document.querySelector('.hours');
const day = document.querySelector('.day');
const km = document.querySelector('.km-H');

const weekOfDay = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

const dateDay = () =>{
    let timeNow = new Date();  //this is a function get the date and hours

    let newDay = timeNow.getDay(); //get day
    let newMonth = timeNow.getMonth(); //get month
    let newYear = timeNow.getFullYear(); //get year

    let hourNow = timeNow.getHours(); //get hours
    let minute = timeNow.getMinutes(); //get minute
    let second = timeNow.getSeconds(); //get second

    let newDayWeek = weekOfDay[newDay];  

    date.innerHTML = `${zeroInsert(newDay)}/${zeroInsert(newMonth)}/${newYear}`;
    hours.innerHTML = `${zeroInsert(hourNow)}:${zeroInsert(minute)}:${zeroInsert(second)}`;
    day.innerHTML = `${newDayWeek}`;
}

const zeroInsert = (time) =>{
    if(time < 10){
        return '0' + time;
    }
    else{
        return time;
    }
}

setInterval(dateDay, 1000);